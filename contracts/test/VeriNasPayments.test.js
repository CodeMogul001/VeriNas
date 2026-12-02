const { expect } = require("chai");
const { ethers } = require("hardhat");

const PRICE = 5_000_000n; // test value only
const ID = ethers.id("investigation-1");

async function setup() {
  const [owner, treasury, payer, other] = await ethers.getSigners();
  const token = await (await ethers.getContractFactory("MockERC20")).deploy();
  const pay = await (await ethers.getContractFactory("VeriNasPayments")).deploy(
    await token.getAddress(), treasury.address, PRICE, owner.address);
  await token.mint(payer.address, 100_000_000n);
  await token.connect(payer).approve(await pay.getAddress(), ethers.MaxUint256);
  return { owner, treasury, payer, other, token, pay };
}

describe("VeriNasPayments", () => {
  it("pays treasury directly, emits event, holds no funds", async () => {
    const { treasury, payer, token, pay } = await setup();
    await expect(pay.connect(payer).pay(ID, PRICE))
      .to.emit(pay, "InvestigationPaid")
      .withArgs(ID, payer.address, await token.getAddress(), PRICE, treasury.address);
    expect(await token.balanceOf(treasury.address)).to.equal(PRICE);
    expect(await token.balanceOf(await pay.getAddress())).to.equal(0n);
    expect(await pay.paidBy(ID)).to.equal(payer.address);
  });

  it("rejects duplicate payment for the same id", async () => {
    const { payer, pay } = await setup();
    await pay.connect(payer).pay(ID, PRICE);
    await expect(pay.connect(payer).pay(ID, PRICE)).to.be.revertedWithCustomError(pay, "AlreadyPaid");
  });

  it("rejects zero id and price mismatch", async () => {
    const { owner, payer, pay } = await setup();
    await expect(pay.connect(payer).pay(ethers.ZeroHash, PRICE)).to.be.revertedWithCustomError(pay, "ZeroId");
    await pay.connect(owner).setPrice(PRICE + 1n);
    await expect(pay.connect(payer).pay(ID, PRICE)).to.be.revertedWithCustomError(pay, "UnexpectedPrice");
  });

  it("reverts without allowance or balance", async () => {
    const { other, pay } = await setup();
    await expect(pay.connect(other).pay(ID, PRICE)).to.be.reverted;
  });

  it("restricts admin functions to owner", async () => {
    const { other, pay } = await setup();
    await expect(pay.connect(other).setPrice(1n)).to.be.reverted;
    await expect(pay.connect(other).setTreasury(other.address)).to.be.reverted;
    await expect(pay.connect(other).pause()).to.be.reverted;
  });

  it("owner can update price/treasury; zero values rejected", async () => {
    const { owner, other, pay } = await setup();
    await pay.connect(owner).setPrice(7n);
    expect(await pay.price()).to.equal(7n);
    await pay.connect(owner).setTreasury(other.address);
    expect(await pay.treasury()).to.equal(other.address);
    await expect(pay.connect(owner).setPrice(0n)).to.be.revertedWithCustomError(pay, "ZeroPrice");
    await expect(pay.connect(owner).setTreasury(ethers.ZeroAddress)).to.be.revertedWithCustomError(pay, "ZeroAddress");
  });

  it("pause blocks payments; unpause restores", async () => {
    const { owner, payer, pay } = await setup();
    await pay.connect(owner).pause();
    await expect(pay.connect(payer).pay(ID, PRICE)).to.be.revertedWithCustomError(pay, "EnforcedPause");
    await pay.connect(owner).unpause();
    await pay.connect(payer).pay(ID, PRICE);
  });

  it("rejects zero-address / zero-price construction", async () => {
    const [owner, t] = await ethers.getSigners();
    const F = await ethers.getContractFactory("VeriNasPayments");
    await expect(F.deploy(ethers.ZeroAddress, t.address, PRICE, owner.address)).to.be.revertedWithCustomError(F, "ZeroAddress");
    await expect(F.deploy(t.address, ethers.ZeroAddress, PRICE, owner.address)).to.be.revertedWithCustomError(F, "ZeroAddress");
    await expect(F.deploy(t.address, t.address, 0n, owner.address)).to.be.revertedWithCustomError(F, "ZeroPrice");
  });

  it("ownership transfer is two-step", async () => {
    const { owner, other, pay } = await setup();
    await pay.connect(owner).transferOwnership(other.address);
    expect(await pay.owner()).to.equal(owner.address);
    await pay.connect(other).acceptOwnership();
    expect(await pay.owner()).to.equal(other.address);
  });
});
