import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import { Workspace } from "../target/types/workspace";
import { expect } from "chai";
import { PublicKey, Keypair, LAMPORTS_PER_SOL, SystemProgram } from "@solana/web3.js";

describe("Simple Messaging dApp", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);

  const program = anchor.workspace.workspace as Program<Workspace>;

  let authority: Keypair;
  let user1: Keypair;
  let user2: Keypair;
  let configPDA: PublicKey;

  const MAX_MESSAGE_LENGTH = 280;

  before(async () => {
    // Generate keypairs
    authority = Keypair.generate();
    user1 = Keypair.generate();
    user2 = Keypair.generate();

    // Fund all accounts with 100 SOL
    await provider.connection.confirmTransaction(
      await provider.connection.requestAirdrop(authority.publicKey, 100 * LAMPORTS_PER_SOL)
    );
    await provider.connection.confirmTransaction(
      await provider.connection.requestAirdrop(user1.publicKey, 100 * LAMPORTS_PER_SOL)
    );
    await provider.connection.confirmTransaction(
      await provider.connection.requestAirdrop(user2.publicKey, 100 * LAMPORTS_PER_SOL)
    );

    // Derive config PDA
    [configPDA] = PublicKey.findProgramAddressSync(
      [Buffer.from("config"), authority.publicKey.toBuffer()],
      program.programId
    );
  });

  it("Initialize Config", async () => {
    await program.methods
      .initializeConfig(MAX_MESSAGE_LENGTH)
      .accounts({
        config: configPDA,
        authority: authority.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .signers([authority])
      .rpc();

    const config = await program.account.config.fetch(configPDA);
    expect(config.isActive).to.be.true;
    expect(config.isPaused).to.be.false;
    expect(config.maxMessageLength).to.equal(MAX_MESSAGE_LENGTH);
    expect(Number(config.totalMessages)).to.equal(0);
    expect(config.authority.toBase58()).to.equal(authority.publicKey.toBase58());
  });

  it("Send first message - Hello World!", async () => {
    const config = await program.account.config.fetch(configPDA);
    const messageId = config.totalMessages;

    const [messagePDA] = PublicKey.findProgramAddressSync(
      [Buffer.from("message"), user1.publicKey.toBuffer(), messageId.toArrayLike(Buffer, "le", 8)],
      program.programId
    );

    const messageContent = "Hello World! This is my first message!";

    await program.methods
      .sendMessage(messageContent)
      .accounts({
        config: configPDA,
        message: messagePDA,
        sender: user1.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .signers([user1])
      .rpc();

    const message = await program.account.message.fetch(messagePDA);
    expect(message.content).to.equal(messageContent);
    expect(message.sender.toBase58()).to.equal(user1.publicKey.toBase58());
    expect(Number(message.messageId)).to.equal(0);

    const updatedConfig = await program.account.config.fetch(configPDA);
    expect(Number(updatedConfig.totalMessages)).to.equal(1);
  });

  it("Send second message from different user", async () => {
    const config = await program.account.config.fetch(configPDA);
    const messageId = config.totalMessages;

    const [messagePDA] = PublicKey.findProgramAddressSync(
      [Buffer.from("message"), user2.publicKey.toBuffer(), messageId.toArrayLike(Buffer, "le", 8)],
      program.programId
    );

    const messageContent = "Greetings from User 2!";

    await program.methods
      .sendMessage(messageContent)
      .accounts({
        config: configPDA,
        message: messagePDA,
        sender: user2.publicKey,
        systemProgram: SystemProgram.programId,
      })
      .signers([user2])
      .rpc();

    const message = await program.account.message.fetch(messagePDA);
    expect(message.content).to.equal(messageContent);
    expect(message.sender.toBase58()).to.equal(user2.publicKey.toBase58());
    expect(Number(message.messageId)).to.equal(1);
  });

  it("Update message by sender", async () => {
    const [messagePDA] = PublicKey.findProgramAddressSync(
      [Buffer.from("message"), user1.publicKey.toBuffer(), Buffer.from([0, 0, 0, 0, 0, 0, 0, 0])],
      program.programId
    );

    const newContent = "Updated: Hello Solana World!";

    await program.methods
      .updateMessage(newContent)
      .accounts({
        config: configPDA,
        message: messagePDA,
        sender: user1.publicKey,
      })
      .signers([user1])
      .rpc();

    const message = await program.account.message.fetch(messagePDA);
    expect(message.content).to.equal(newContent);
  });

  it("Fail to send empty message", async () => {
    const config = await program.account.config.fetch(configPDA);
    const messageId = config.totalMessages;

    const [messagePDA] = PublicKey.findProgramAddressSync(
      [Buffer.from("message"), user1.publicKey.toBuffer(), messageId.toArrayLike(Buffer, "le", 8)],
      program.programId
    );

    try {
      await program.methods
        .sendMessage("")
        .accounts({
          config: configPDA,
          message: messagePDA,
          sender: user1.publicKey,
          systemProgram: SystemProgram.programId,
        })
        .signers([user1])
        .rpc();
      expect.fail("Should have thrown error");
    } catch (error) {
      expect(error.message).to.include("EmptyMessage");
    }
  });

  it("Fail to update message by non-sender", async () => {
    const [messagePDA] = PublicKey.findProgramAddressSync(
      [Buffer.from("message"), user1.publicKey.toBuffer(), Buffer.from([0, 0, 0, 0, 0, 0, 0, 0])],
      program.programId
    );

    try {
      await program.methods
        .updateMessage("Hacked message!")
        .accounts({
          config: configPDA,
          message: messagePDA,
          sender: user2.publicKey,
        })
        .signers([user2])
        .rpc();
      expect.fail("Should have thrown error");
    } catch (error) {
      expect(error.message).to.include("ConstraintSeeds");
    }
  });
});
