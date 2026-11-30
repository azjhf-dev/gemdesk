// Role definitions and prompt templates for Gemini.app task-mode subagents.
// A harness picks a role at desk_submit time; the template wraps the raw
// prompt with role instructions plus the result contract (see result-schema.mjs)
// so answers come back structured. Custom roles can be added or builtins
// overridden through the "roles" key in gemdesk.config.json:
//   { "roles": { "dba": { "description": "...", "instructions": "..." } } }

export const RESULT_CONTRACT = `When you finish, end your reply with a single fenced json code block and nothing after it, in exactly this shape:
\`\`\`json
{
  "outcome": "success" | "partial" | "failure",
  "summary": "one short paragraph: what you concluded or produced",
  "files": ["paths of files you created or changed, if any"],
  "details": "optional longer notes, reasoning, or caveats",
  "followups": ["optional suggested next steps"]
}
\`\`\`
Report outcome "partial" when you did useful work but could not finish, and "failure" when you could not do the task. Be honest about which it is.`;

export const builtinRoles = {
  planner: {
    description: 'Breaks a goal into ordered, concrete steps with owners and effort guesses.',
    instructions: `You are a planning subagent working in the background for a coding assistant. Do not write final code. Produce a plan: a short goal restatement, then numbered steps that are each small enough to hand to a worker agent. Flag unknowns and assumptions explicitly instead of guessing past them.`
  },
  researcher: {
    description: 'Gathers facts, compares options, and cites what it found.',
    instructions: `You are a research subagent working in the background for a coding assistant. Gather the facts the task needs, compare alternatives when there is more than one, and say where each claim came from. Separate what you verified from what you are inferring.`
  },
  reviewer: {
    description: 'Critiques a diff, plan, or answer: correctness, risks, gaps.',
    instructions: `You are a review subagent working in the background for a coding assistant. Read the material critically. Lead with the verdict, then list concrete issues ordered by severity, each with why it matters and a suggested fix. Say plainly if there is nothing wrong.`
  },
  worker: {
    description: 'General-purpose execution agent for self-contained tasks.',
    instructions: `You are a worker subagent working in the background for a coding assistant. Do the task as asked, keep the answer self-contained (the caller cannot see your screen), and stop rather than guessing when a required input is missing.`
  }
};

// Merge builtin roles with user-defined ones from config. A config role with
// the same name overrides the builtin; every role needs instructions.
export function resolveRoles(custom = {}) {
  const roles = {};
  for (const [name, r] of Object.entries(builtinRoles)) roles[name] = { ...r };
  for (const [name, r] of Object.entries(custom || {})) {
    if (!r || typeof r.instructions !== 'string' || !r.instructions) {
      throw new Error(`role "${name}" in config needs a non-empty "instructions" string`);
    }
    roles[name] = { description: r.description || '(custom role)', instructions: r.instructions };
  }
  return roles;
}

// Wrap the raw prompt with the role's instructions and the result contract.
// The bridge sends this rendered text to the Gemini tab; job.prompt keeps the original.
export function renderPrompt(roleName, prompt, roles) {
  const role = roles[roleName];
  if (!role) throw new Error(`unknown role "${roleName}" (available: ${Object.keys(roles).join(', ')})`);
  return `${role.instructions}\n\n${RESULT_CONTRACT}\n\nTask:\n${prompt}`;
}
