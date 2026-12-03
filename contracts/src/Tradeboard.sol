// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";

/// @notice Montra coins expose the wallet that launched them.
interface ICreatorToken {
    function creator() external view returns (address);
}

/**
 * @title Tradeboard
 * @notice Buy and sell any coin launched on Montra, with every trader's record kept on-chain: HYPE in, HYPE out, tokens
 *         still held from buys here, their cost, and realized profit or loss, per coin. Sites (and this one) rank traders
 *         from those records; nobody can edit them.
 *
 *         Realized P&L uses average cost: a sell of tokens bought here books its HYPE out minus the average cost of those
 *         tokens. Tokens a wallet got elsewhere and sells here aren't counted in P&L (their share of the HYPE out is left
 *         out), so nobody can fake a profit by selling tokens with no recorded cost.
 *
 *         Swaps go straight through the coin's Uniswap v4 pool (HYPE is currency0). A router fee (`feeBps`, at most
 *         MAX_FEE_BPS) is taken in HYPE: from the input on a buy, from the output on a sell; it's part of the cost and
 *         proceeds the record keeps. `creatorShareBps` of the fee is credited to the coin's creator, who claims it with
 *         `claim`; the rest goes to the fee vault. `quoteBuy` / `quoteSell` run the same swap and revert with the result.
 *         The owner can change only the fee within its cap and the creator's share within its range.
 */
contract Tradeboard is IUnlockCallback, Ownable2Step, ReentrancyGuard {
    using SafeERC20 for IERC20;

    uint256 public constant BPS = 10_000;
    uint16 public constant MAX_FEE_BPS = 100;
    uint16 public constant MIN_CREATOR_SHARE_BPS = 5_000;

    IPoolManager public immutable poolManager;
    address payable public immutable feeVault;
    IHooks public immutable hooks;
    uint24 public immutable poolFee;
    int24 public immutable tickSpacing;

    uint16 public feeBps;
    uint16 public creatorShareBps;

    /// @notice One trader's record on one coin. HYPE amounts include the router fee (paid on buys, kept on sells).
    struct Position {
        uint256 spent; // HYPE paid for buys
        uint256 received; // HYPE got from sells
        uint256 bought; // tokens bought
        uint256 sold; // tokens sold
        uint256 held; // tokens bought here and not yet sold here
        uint256 cost; // HYPE cost of `held`, at average cost
        int256 realized; // profit (or loss) booked on sells of tokens bought here
        uint32 trades;
        uint40 lastTrade;
    }

    mapping(address coin => mapping(address trader => Position)) private _pos;
    mapping(address coin => address[]) private _traders;
    mapping(address trader => address[]) private _coinsOf;

    mapping(address creator => uint256) public owed;
    mapping(address creator => uint256) public earned;
    mapping(address coin => uint256) public volume;
    uint256 public totalVolume;
    address[] private _coins;
    uint256 public tradeCount;

    event Traded(
        address indexed trader,
        address indexed coin,
        bool buy,
        uint256 hypeAmount,
        uint256 coinAmount,
        uint256 fee,
        int256 realized
    );
    event Claimed(address indexed creator, uint256 amount);
    event SettingsSet(uint16 feeBps, uint16 creatorShareBps);

    error InvalidConfig();
    error QuoteResult(uint256 amountOut);
    error NotPoolManager();
    error ZeroAmount();
    error Expired();
    error Slippage(uint256 amountOut, uint256 minOut);
    error Overpaid(uint256 paid, uint256 budget);
    error NothingOwed();
    error TransferFailed();

    struct Job {
        address coin;
        bool buy;
        uint256 amountIn;
        address recipient;
        bool quoting;
    }

    constructor(
        address owner_,
        IPoolManager poolManager_,
        address payable feeVault_,
        IHooks hooks_,
        uint24 poolFee_,
        int24 tickSpacing_,
        uint16 feeBps_,
        uint16 creatorShareBps_
    ) Ownable(owner_) {
        if (address(poolManager_) == address(0) || feeVault_ == address(0) || tickSpacing_ <= 0) {
            revert InvalidConfig();
        }
        poolManager = poolManager_;
        feeVault = feeVault_;
        hooks = hooks_;
        poolFee = poolFee_;
        tickSpacing = tickSpacing_;
        _set(feeBps_, creatorShareBps_);
    }

    receive() external payable {
        // Only the PoolManager sends HYPE here (a sell's output, taken to the router before the fee comes off).
        if (msg.sender != address(poolManager)) revert TransferFailed();
    }

    // ------------------------------------------------------------------ swaps

    /// @notice Buys `coin` with the HYPE sent. The router fee comes off the HYPE first. Reverts below `minOut` tokens.
    function buy(address coin, uint256 minOut, uint256 deadline) external payable nonReentrant returns (uint256 got) {
        if (block.timestamp > deadline) revert Expired();
        if (msg.value == 0) revert ZeroAmount();
        uint256 fee = (msg.value * feeBps) / BPS;
        uint256 spend = msg.value - fee;
        uint256 paid;
        (paid, got) = _swap(Job({coin: coin, buy: true, amountIn: spend, recipient: msg.sender, quoting: false}));
        if (paid < spend) fee = (paid * feeBps) / (BPS - feeBps);
        if (got < minOut) revert Slippage(got, minOut);
        _takeFee(coin, fee);
        uint256 refund = msg.value - paid - fee;
        if (refund != 0) _sendHype(msg.sender, refund);

        Position storage p = _open(coin, msg.sender);
        p.spent += paid + fee;
        p.bought += got;
        p.held += got;
        p.cost += paid + fee;
        _record(coin, paid + fee);
        emit Traded(msg.sender, coin, true, paid + fee, got, fee, 0);
    }

    /// @notice Sells `amountIn` of `coin` for HYPE (approve first). The router fee comes off the HYPE out.
    function sell(address coin, uint256 amountIn, uint256 minOut, uint256 deadline)
        external
        nonReentrant
        returns (uint256 out)
    {
        if (block.timestamp > deadline) revert Expired();
        if (amountIn == 0) revert ZeroAmount();
        IERC20(coin).safeTransferFrom(msg.sender, address(this), amountIn);
        (uint256 paid, uint256 got) =
            _swap(Job({coin: coin, buy: false, amountIn: amountIn, recipient: address(this), quoting: false}));
        if (paid < amountIn) IERC20(coin).safeTransfer(msg.sender, amountIn - paid);
        uint256 fee = (got * feeBps) / BPS;
        out = got - fee;
        if (out < minOut) revert Slippage(out, minOut);
        _takeFee(coin, fee);
        _sendHype(msg.sender, out);

        int256 booked = _book(_open(coin, msg.sender), paid, out);
        _record(coin, got);
        emit Traded(msg.sender, coin, false, out, paid, fee, booked);
    }

    /// @notice Tokens a buy of `hypeIn` would get right now. Always reverts with QuoteResult; call it with eth_call.
    function quoteBuy(address coin, uint256 hypeIn) external returns (uint256) {
        if (hypeIn == 0) revert ZeroAmount();
        _swap(
            Job({
                coin: coin,
                buy: true,
                amountIn: hypeIn - (hypeIn * feeBps) / BPS,
                recipient: address(this),
                quoting: true
            })
        );
        return 0; // unreachable
    }

    /// @notice HYPE (after the fee) a sell of `amountIn` would get right now. Always reverts with QuoteResult.
    function quoteSell(address coin, uint256 amountIn) external returns (uint256) {
        if (amountIn == 0) revert ZeroAmount();
        _swap(Job({coin: coin, buy: false, amountIn: amountIn, recipient: address(this), quoting: true}));
        return 0; // unreachable
    }

    // --------------------------------------------------------------- creators

    /// @notice Sends a creator everything they've earned. Anyone may call it for any creator.
    function claim(address creator) external nonReentrant returns (uint256 amount) {
        amount = owed[creator];
        if (amount == 0) revert NothingOwed();
        owed[creator] = 0;
        _sendHype(creator, amount);
        emit Claimed(creator, amount);
    }

    // ------------------------------------------------------------------ views

    function positionOf(address coin, address trader) external view returns (Position memory) {
        return _pos[coin][trader];
    }

    function traderCount(address coin) external view returns (uint256) {
        return _traders[coin].length;
    }

    /// @notice Traders of `coin`, `limit` from `start` (in the order of their first trade), with their records.
    function board(address coin, uint256 start, uint256 limit)
        external
        view
        returns (address[] memory traders, Position[] memory positions)
    {
        address[] storage all = _traders[coin];
        uint256 end = start + limit > all.length ? all.length : start + limit;
        if (start >= end) return (traders, positions);
        traders = new address[](end - start);
        positions = new Position[](end - start);
        for (uint256 i = start; i < end; ++i) {
            traders[i - start] = all[i];
            positions[i - start] = _pos[coin][all[i]];
        }
    }

    /// @notice Every coin `trader` has traded here, with its record on each.
    function portfolio(address trader) external view returns (address[] memory list, Position[] memory positions) {
        list = _coinsOf[trader];
        positions = new Position[](list.length);
        for (uint256 i; i < list.length; ++i) {
            positions[i] = _pos[list[i]][trader];
        }
    }

    function keyFor(address coin) public view returns (PoolKey memory) {
        return PoolKey({
            currency0: Currency.wrap(address(0)),
            currency1: Currency.wrap(coin),
            fee: poolFee,
            tickSpacing: tickSpacing,
            hooks: hooks
        });
    }

    function creatorOf(address coin) external view returns (address) {
        return _creatorOf(coin);
    }

    function coinCount() external view returns (uint256) {
        return _coins.length;
    }

    /// @notice Coins traded here, `limit` from `start` (in the order they were first traded), with volume and traders.
    function coins(uint256 start, uint256 limit)
        external
        view
        returns (address[] memory list, uint256[] memory volumes, uint256[] memory traders)
    {
        uint256 end = start + limit > _coins.length ? _coins.length : start + limit;
        if (start >= end) return (list, volumes, traders);
        list = new address[](end - start);
        volumes = new uint256[](end - start);
        traders = new uint256[](end - start);
        for (uint256 i = start; i < end; ++i) {
            list[i - start] = _coins[i];
            volumes[i - start] = volume[_coins[i]];
            traders[i - start] = _traders[_coins[i]].length;
        }
    }

    // ------------------------------------------------------------------ owner

    function setSettings(uint16 feeBps_, uint16 creatorShareBps_) external onlyOwner {
        _set(feeBps_, creatorShareBps_);
    }

    // --------------------------------------------------------------- v4 swap

    function _swap(Job memory job) private returns (uint256 paid, uint256 out) {
        if (job.coin == address(0)) revert InvalidConfig();
        return abi.decode(poolManager.unlock(abi.encode(job)), (uint256, uint256));
    }

    /// @inheritdoc IUnlockCallback
    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        if (msg.sender != address(poolManager)) revert NotPoolManager();
        Job memory j = abi.decode(data, (Job));
        PoolKey memory key = keyFor(j.coin);
        // HYPE is currency0, so a buy swaps 0 -> 1.
        bool zeroForOne = j.buy;
        BalanceDelta delta = poolManager.swap(
            key,
            SwapParams({
                zeroForOne: zeroForOne,
                amountSpecified: -SafeCast.toInt256(j.amountIn),
                sqrtPriceLimitX96: zeroForOne ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1
            }),
            ""
        );
        (int128 inDelta, int128 outDelta) =
            zeroForOne ? (delta.amount0(), delta.amount1()) : (delta.amount1(), delta.amount0());
        // forge-lint: disable-next-line(unsafe-typecast)
        uint256 paid = inDelta < 0 ? uint256(uint128(-inDelta)) : 0;
        // forge-lint: disable-next-line(unsafe-typecast)
        uint256 out = outDelta > 0 ? uint256(uint128(outDelta)) : 0;
        if (paid > j.amountIn) revert Overpaid(paid, j.amountIn);
        if (j.quoting) revert QuoteResult(j.buy ? out : out - (out * feeBps) / BPS);

        if (paid != 0) {
            if (zeroForOne) {
                poolManager.settle{value: paid}();
            } else {
                poolManager.sync(key.currency1);
                IERC20(j.coin).safeTransfer(address(poolManager), paid);
                poolManager.settle();
            }
        }
        if (out != 0) poolManager.take(zeroForOne ? key.currency1 : key.currency0, j.recipient, out);
        return abi.encode(paid, out);
    }

    // --------------------------------------------------------------- internal

    /// @dev Books a sell of `amount` tokens for `out` HYPE: only the part covered by tokens bought here counts in P&L.
    function _book(Position storage p, uint256 amount, uint256 out) private returns (int256 booked) {
        p.sold += amount;
        p.received += out;
        uint256 counted = amount < p.held ? amount : p.held;
        if (counted == 0) return 0;
        uint256 basis = (p.cost * counted) / p.held;
        uint256 proceeds = (out * counted) / amount;
        booked = SafeCast.toInt256(proceeds) - SafeCast.toInt256(basis);
        p.realized += booked;
        p.held -= counted;
        p.cost -= basis;
    }

    function _open(address coin, address trader) private returns (Position storage p) {
        p = _pos[coin][trader];
        if (p.trades == 0) {
            _traders[coin].push(trader);
            _coinsOf[trader].push(coin);
        }
        p.trades += 1;
        p.lastTrade = uint40(block.timestamp);
    }

    function _set(uint16 feeBps_, uint16 creatorShareBps_) private {
        if (feeBps_ > MAX_FEE_BPS || creatorShareBps_ < MIN_CREATOR_SHARE_BPS || creatorShareBps_ > BPS) {
            revert InvalidConfig();
        }
        feeBps = feeBps_;
        creatorShareBps = creatorShareBps_;
        emit SettingsSet(feeBps_, creatorShareBps_);
    }

    function _takeFee(address coin, uint256 fee) private {
        if (fee == 0) return;
        address creator = _creatorOf(coin);
        uint256 cut;
        if (creator != address(0)) {
            cut = (fee * creatorShareBps) / BPS;
            owed[creator] += cut;
            earned[creator] += cut;
        }
        if (fee - cut != 0) _sendHype(feeVault, fee - cut);
    }

    function _record(address coin, uint256 hype) private {
        if (volume[coin] == 0) _coins.push(coin);
        volume[coin] += hype;
        totalVolume += hype;
        ++tradeCount;
    }

    function _creatorOf(address coin) private view returns (address) {
        if (coin.code.length == 0) return address(0);
        try ICreatorToken(coin).creator() returns (address c) {
            return c;
        } catch {
            return address(0);
        }
    }

    function _sendHype(address to, uint256 amount) private {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
