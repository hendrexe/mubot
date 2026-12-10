import { AttachmentBuilder, EmbedBuilder, MessageFlags, SlashCommandBuilder } from 'discord.js';
import OpenAI from 'openai';
import { botConfig } from '../config/bot.config';
import { env } from '../config/env';
import { defineCommand } from '../core/define';
import { UserError } from '../core/errors';

const models = [
  ['GPT-6 Luna', 'gpt-6-luna'],
  ['Claude Haiku 5.5', 'claude-haiku-5.5'],
  ['DeepSeek V4.1 Flash', 'deepseek-v4.1-flash'],
  ['gpt-oss 120B', 'gpt-oss-120b'],
  ['GLM 5.3 Flash', 'glm-5.3-flash'],
  ['Gemini 3.8 Flash', 'gemini-3.8-flash'],
  ['Qwen3.8 27B', 'qwen3.8-27b'],
  ['Kimi K2.6', 'kimi-k2.6'],
  ['Claude Sonnet 5.5', 'claude-sonnet-5.5'],
  ['GPT-6.2 Sol', 'gpt-6.2-sol'],
  ['Gemini 3.1 Pro', 'gemini-3.1-pro'],
  ['Grok 4.7', 'grok-4.7'],
] as const;

const data = new SlashCommandBuilder()
  .setName('ai')
  .setDescription('Ask an AI model a question')
  .addStringOption((option) =>
    option.setName('message').setDescription('Your prompt').setRequired(true).setMaxLength(4000),
  )
  .addStringOption((option) =>
    option
      .setName('model')
      .setDescription('Choose a model instead of the configured default')
      .addChoices(...models.map(([name, value]) => ({ name, value }))),
  );

export const aiCommand = defineCommand({
  data,

  async execute(interaction, ctx) {
    const allowedUsers = env.AI_ALLOWED_USER_IDS.split(',').map((id) => id.trim());
    if (!allowedUsers.includes(interaction.user.id)) {
      throw new UserError('You are not authorized to use this command.');
    }

    const apiKey = env.BOTHOSTING_AI_API_KEY ?? env.OPENAI_API_KEY;
    const baseURL = env.BOTHOSTING_AI_BASE_URL ?? env.OPENAI_BASE_URL;
    const selectedModel = interaction.options.getString('model');
    if (selectedModel && !models.some(([, id]) => id === selectedModel)) {
      throw new UserError('That AI model is not available.');
    }
    const model = selectedModel ?? env.BOTHOSTING_AI_MODEL;
    if (!apiKey || !baseURL || !model) {
      throw new UserError('AI is not configured. Please contact the bot administrator.');
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const client = new OpenAI({ apiKey, baseURL, timeout: 60_000, maxRetries: 2 });
    let answer: OpenAI.Chat.Completions.ChatCompletion;
    try {
      answer = await client.chat.completions.create({
        model,
        messages: [{ role: 'user', content: interaction.options.getString('message', true) }],
      });
    } catch (error) {
      const status: unknown = error instanceof OpenAI.APIError ? error.status : undefined;
      ctx.logger.warn({ status }, 'AI request failed');
      if (status === 402)
        throw new UserError('AI is currently unavailable due to its usage limit.');
      if (status === 429) throw new UserError('AI is busy. Please try again later.');
      throw new UserError('The AI request failed. Please try again later.');
    }

    const content = answer.choices[0]?.message.content?.trim();
    if (!content) throw new UserError('The AI model returned an empty response.');

    const truncated = content.length > 4096;
    const description = truncated
      ? `${content.slice(0, 3900)}\n\n*Full response attached.*`
      : content;
    const metadata = [answer.model || model];
    if (answer.usage) metadata.push(`${answer.usage.total_tokens.toLocaleString()} tokens`);
    const embed = new EmbedBuilder()
      .setColor(botConfig.colors.primary)
      .setTitle('AI Response')
      .setDescription(description)
      .setFooter({ text: metadata.join(' | ') })
      .setTimestamp();
    const files = truncated
      ? [new AttachmentBuilder(Buffer.from(content, 'utf8'), { name: 'ai-response.txt' })]
      : [];
    await interaction.editReply({ embeds: [embed], files, allowedMentions: { parse: [] } });
  },
});
