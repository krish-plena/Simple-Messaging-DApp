use anchor_lang::prelude::*;

declare_id!("9YEJdU2baW1Ss6UCtbeTdMb41uNhzTvJYZC3UowWkN2Z");

#[program]
pub mod workspace {
    use super::*;

    // max_message_length: u16, Maximum characters per message, 280
    pub fn initialize_config(
        ctx: Context<InitializeConfig>,
        max_message_length: u16,
    ) -> Result<()> {
        let config = &mut ctx.accounts.config;
        config.bump = ctx.bumps.config;
        config.authority = ctx.accounts.authority.key();
        config.is_active = true;
        config.is_paused = false;
        config.max_message_length = max_message_length;
        config.total_messages = 0;
        config.version = 1;
        Ok(())
    }

    pub fn send_message(
        ctx: Context<SendMessage>,
        content: String,
    ) -> Result<()> {
        let config = &ctx.accounts.config;
        require!(config.is_active && !config.is_paused, ErrorCode::ConfigInactive);
        require!(content.len() <= config.max_message_length as usize, ErrorCode::MessageTooLong);
        require!(!content.is_empty(), ErrorCode::EmptyMessage);

        let message = &mut ctx.accounts.message;
        message.bump = ctx.bumps.message;
        message.sender = ctx.accounts.sender.key();
        message.content = content;
        message.timestamp = Clock::get()?.unix_timestamp;
        message.message_id = config.total_messages;

        // Update config
        let config = &mut ctx.accounts.config;
        config.total_messages = config.total_messages.checked_add(1).ok_or(ErrorCode::MathOverflow)?;

        msg!("Hello World! Message sent: {}", message.content);
        Ok(())
    }

    pub fn update_message(
        ctx: Context<UpdateMessage>,
        new_content: String,
    ) -> Result<()> {
        let config = &ctx.accounts.config;
        require!(config.is_active && !config.is_paused, ErrorCode::ConfigInactive);
        require!(new_content.len() <= config.max_message_length as usize, ErrorCode::MessageTooLong);
        require!(!new_content.is_empty(), ErrorCode::EmptyMessage);

        let message = &mut ctx.accounts.message;
        message.content = new_content;
        message.timestamp = Clock::get()?.unix_timestamp;

        msg!("Message updated!");
        Ok(())
    }
}

// ==================== ACCOUNTS ====================

#[account]
pub struct Config {
    pub bump: u8,
    pub authority: Pubkey,
    pub is_active: bool,
    pub is_paused: bool,
    pub max_message_length: u16,
    pub total_messages: u64,
    pub version: u8,
}

impl Config {
    pub const LEN: usize = 1 + 32 + 1 + 1 + 2 + 8 + 1;
}

#[account]
pub struct Message {
    pub bump: u8,
    pub sender: Pubkey,
    pub content: String,
    pub timestamp: i64,
    pub message_id: u64,
}

impl Message {
    pub const MAX_CONTENT_LEN: usize = 280;
    pub const LEN: usize = 1 + 32 + (4 + Self::MAX_CONTENT_LEN) + 8 + 8;
}

// ==================== CONTEXTS ====================

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(
        init,
        seeds = [b"config", authority.key().as_ref()],
        bump,
        payer = authority,
        space = 8 + Config::LEN
    )]
    pub config: Account<'info, Config>,
    #[account(mut)]
    pub authority: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SendMessage<'info> {
    #[account(
        mut,
        seeds = [b"config", config.authority.as_ref()],
        bump = config.bump,
    )]
    pub config: Account<'info, Config>,
    #[account(
        init,
        seeds = [b"message", sender.key().as_ref(), &config.total_messages.to_le_bytes()],
        bump,
        payer = sender,
        space = 8 + Message::LEN
    )]
    pub message: Account<'info, Message>,
    #[account(mut)]
    pub sender: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdateMessage<'info> {
    #[account(
        seeds = [b"config", config.authority.as_ref()],
        bump = config.bump,
    )]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        seeds = [b"message", sender.key().as_ref(), &message.message_id.to_le_bytes()],
        bump = message.bump,
        constraint = message.sender == sender.key() @ ErrorCode::Unauthorized
    )]
    pub message: Account<'info, Message>,
    #[account(mut)]
    pub sender: Signer<'info>,
}

// ==================== ERRORS ====================

#[error_code]
pub enum ErrorCode {
    #[msg("Math overflow occurred")]
    MathOverflow,
    #[msg("Config is inactive or paused")]
    ConfigInactive,
    #[msg("Message content too long")]
    MessageTooLong,
    #[msg("Message cannot be empty")]
    EmptyMessage,
    #[msg("Unauthorized access")]
    Unauthorized,
}
