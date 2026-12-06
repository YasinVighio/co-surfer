export interface ToolCall {
  id: string;
  name: string;
  arguments: string;
}

export type ChatMessage =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: ToolCall[] }
  // `ok` and `summary` are for the step timeline only; they are never sent to the model.
  | { role: 'tool'; toolCallId: string; content: string; ok?: boolean; summary?: string };

export interface ToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface GenerateParams {
  system: string;
  messages: ChatMessage[];
  tools?: ToolSpec[];
  signal?: AbortSignal;
  // When set, the response is streamed and text deltas are reported as they arrive (FR-COP-02).
  onText?: (delta: string) => void;
}

export interface GenerateResult {
  text: string;
  toolCalls: ToolCall[];
  // As reported by the service; absent when it reported none.
  usage?: { promptTokens: number; completionTokens: number };
}

// Provider-agnostic interface (ARCHITECTURE: Model integration).
export interface ModelProvider {
  generate(params: GenerateParams): Promise<GenerateResult>;
}

export class ModelError extends Error {}
