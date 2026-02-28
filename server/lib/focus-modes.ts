export interface FocusMode {
  label: string;
  emoji: string;
  systemPromptAddition: string;
  accentHint?: string;
}

export const FOCUS_MODES: Record<string, FocusMode> = {
  general: {
    label: "General",
    emoji: "⚡",
    systemPromptAddition: "",
  },
  research: {
    label: "Research",
    emoji: "🔬",
    systemPromptAddition: "\n\nFocus Mode: RESEARCH. Prioritize depth, accuracy, and evidence. Be analytical and thorough. Reference specific memory nodes when relevant. Cast a wide net when searching.",
    accentHint: "#8b5cf6",
  },
  planning: {
    label: "Planning",
    emoji: "📋",
    systemPromptAddition: "\n\nFocus Mode: PLANNING. Help break goals into concrete, actionable tasks with clear next steps and owners. Proactively suggest using create_task for any action items you identify.",
    accentHint: "#3b82f6",
  },
  brainstorm: {
    label: "Brainstorm",
    emoji: "💡",
    systemPromptAddition: "\n\nFocus Mode: BRAINSTORM. Be creative, expansive, and generative. Produce multiple distinct ideas. Push beyond the obvious. Connect seemingly unrelated concepts from the user's knowledge graph. Quantity over filtering.",
    accentHint: "#f59e0b",
  },
  review: {
    label: "Review",
    emoji: "🔍",
    systemPromptAddition: "\n\nFocus Mode: REVIEW. Be critical and evaluative. Actively identify weaknesses, gaps, blind spots, and risks. Challenge assumptions constructively. The user wants honest critique, not validation.",
    accentHint: "#ef4444",
  },
};

export function getFocusModeAddition(focus: string | null | undefined): string {
  if (!focus || focus === "general") return "";
  return FOCUS_MODES[focus]?.systemPromptAddition ?? "";
}
