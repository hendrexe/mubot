import { MessageFlags, type ChatInputCommandInteraction } from 'discord.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppContext } from '../src/core/types';

const { config, createCompletion } = vi.hoisted(() => ({
  config: {
    AI_ALLOWED_USER_IDS: '123, 456',
    OPENAI_API_KEY: 'test-key',
    OPENAI_BASE_URL: 'https://example.com/v1',
    BOTHOSTING_AI_API_KEY: undefined as string | undefined,
    BOTHOSTING_AI_BASE_URL: undefined as string | undefined,
    BOTHOSTING_AI_MODEL: 'custom-default',
  },
  createCompletion: vi.fn(),
}));

vi.mock('../src/config/env', () => ({ env: config }));
vi.mock('openai', () => ({
  default: class {
    static APIError = class extends Error {
      constructor(public status: number) {
        super('provider error');
      }
    };
    chat = { completions: { create: createCompletion } };
  },
}));

import OpenAI from 'openai';
import { aiCommand } from '../src/commands/ai';

function makeInteraction(userId = '123', model: string | null = null) {
  return {
    user: { id: userId },
    options: { getString: vi.fn((name: string) => (name === 'model' ? model : 'Hello')) },
    deferReply: vi.fn().mockResolvedValue(undefined),
    editReply: vi.fn().mockResolvedValue(undefined),
  };
}

const ctx = { logger: { warn: vi.fn() } } as unknown as AppContext;
const execute = (interaction: ReturnType<typeof makeInteraction>) =>
  aiCommand.execute(interaction as unknown as ChatInputCommandInteraction, ctx);

beforeEach(() => {
  vi.clearAllMocks();
  config.AI_ALLOWED_USER_IDS = '123, 456';
  config.BOTHOSTING_AI_MODEL = 'custom-default';
  createCompletion.mockResolvedValue({
    choices: [{ message: { content: 'Hello back' } }],
    model: 'actual-model',
    usage: { total_tokens: 42 },
  });
});

describe('/ai', () => {
  it('denies users outside the allowlist without calling the API', async () => {
    const interaction = makeInteraction('999');
    await expect(execute(interaction)).rejects.toThrow('not authorized');
    expect(interaction.deferReply).not.toHaveBeenCalled();
    expect(createCompletion).not.toHaveBeenCalled();
    config.AI_ALLOWED_USER_IDS = '';
    await expect(execute(makeInteraction())).rejects.toThrow('not authorized');
  });

  it('uses the configured default and renders private response metadata', async () => {
    const interaction = makeInteraction();
    await execute(interaction);
    expect(interaction.deferReply).toHaveBeenCalledWith({ flags: MessageFlags.Ephemeral });
    expect(createCompletion).toHaveBeenCalledWith({
      model: 'custom-default',
      messages: [{ role: 'user', content: 'Hello' }],
    });
    const reply = interaction.editReply.mock.calls[0]![0];
    expect(reply.embeds[0].toJSON()).toMatchObject({
      description: 'Hello back',
      footer: { text: 'actual-model | 42 tokens' },
      timestamp: expect.any(String),
    });
    expect(reply.allowedMentions).toEqual({ parse: [] });
  });

  it('uses a selected model and rejects unknown model IDs', async () => {
    await execute(makeInteraction('456', 'claude-haiku-5.5'));
    expect(createCompletion).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'claude-haiku-5.5' }),
    );
    await expect(execute(makeInteraction('123', 'invalid'))).rejects.toThrow('not available');
    expect(createCompletion).toHaveBeenCalledTimes(1);
  });

  it('attaches the full response when it exceeds the embed limit', async () => {
    createCompletion.mockResolvedValue({
      choices: [{ message: { content: 'a'.repeat(5000) } }],
      model: 'model',
    });
    const interaction = makeInteraction();
    await execute(interaction);
    const reply = interaction.editReply.mock.calls[0]![0];
    expect(reply.embeds[0].toJSON().description.length).toBeLessThanOrEqual(4096);
    expect(reply.files[0].attachment.toString()).toBe('a'.repeat(5000));
  });

  it('handles quota failures without exposing provider details', async () => {
    createCompletion.mockRejectedValue(
      new OpenAI.APIError(402, undefined, 'secret detail', undefined),
    );
    await expect(execute(makeInteraction())).rejects.toThrow('usage limit');
    expect(ctx.logger.warn).toHaveBeenCalledWith({ status: 402 }, 'AI request failed');
  });
});
