// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {BoardFeeVault} from "../src/BoardFeeVault.sol";
import {Tradeboard} from "../src/Tradeboard.sol";

/// Trades real $ROOM on a fork of Elysium and checks the record. Skipped unless ELYSIUM_RPC_URL is set.
///   ELYSIUM_RPC_URL=https://rpc.elysium.kinetiq.xyz forge test --match-contract TradeboardFork -vv
contract TradeboardForkTest is Test {
    IPoolManager constant PM = IPoolManager(0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1);
    IHooks constant MONTRA_HOOK = IHooks(0x6b1216A40B65c83e9c9e18a562C446697B8cf8EC);
    address constant ROOM = 0x431387f7f22370553B15cC561cD325CFd0b70ac1;
    address constant ROOM_CREATOR = 0xB08Abe37b9Dd68cc6916061f05b8e75C4c5B5f31;

    function setUp() public {
        string memory url = vm.envOr("ELYSIUM_RPC_URL", string(""));
        if (bytes(url).length == 0) vm.skip(true);
        vm.createSelectFork(url);
    }

    function test_roomTrades() public {
        BoardFeeVault vault = new BoardFeeVault(address(this), address(this));
        Tradeboard board =
            new Tradeboard(address(this), PM, payable(address(vault)), MONTRA_HOOK, 8388608, 200, 30, 5000);
        address early = makeAddr("early");
        address late = makeAddr("late");
        vm.deal(early, 1 ether);
        vm.deal(late, 5 ether);
        vm.prank(early);
        uint256 got = board.buy{value: 0.5 ether}(ROOM, 0, block.timestamp);
        vm.prank(late);
        board.buy{value: 3 ether}(ROOM, 0, block.timestamp);
        vm.startPrank(early);
        IERC20(ROOM).approve(address(board), got);
        uint256 out = board.sell(ROOM, got, 0, block.timestamp);
        vm.stopPrank();
        Tradeboard.Position memory p = board.positionOf(ROOM, early);
        assertGt(out, 0.5 ether);
        assertEq(p.realized, int256(out) - int256(0.5 ether));
        assertEq(p.held, 0);
        assertGt(board.owed(ROOM_CREATOR), 0);
        (address[] memory traders,) = board.board(ROOM, 0, 10);
        assertEq(traders.length, 2);
        emit log_named_decimal_int("early trader realized (HYPE)", p.realized, 18);
    }
}
