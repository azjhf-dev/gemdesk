import { z } from 'zod';

// The structured result every role contract asks the Gemini tab to end with.
// "files" names artifacts the job produced or touched, "summary" is the
// one-paragraph answer a harness can quote without parsing anything else.
export const resultSchema = z.object({
  outcome: z.enum(['success', 'partial', 'failure']),
  summary: z.string().min(1),
  files: z.array(z.string()).optional(),
  details: z.string().optional(),
  followups: z.array(z.string()).optional()
});

// Extract and validate the trailing fenced json block the result contract
// asks for. Returns { structured, raw }: structured is the parsed object or
// null when the model answered in free text, raw is always the full reply.
export function parseResult(raw) {
  const text = String(raw ?? '');
  const fenced = [...text.matchAll(/```(?:json)?\s*\n([\s\S]*?)```/g)];
  for (let i = fenced.length - 1; i >= 0; i--) {
    const parsed = tryJson(fenced[i][1]);
    if (parsed) return { structured: parsed, raw: text };
  }
  // Last resort: the whole reply is one JSON document.
  const whole = tryJson(text);
  return { structured: whole, raw: text };
}

function tryJson(s) {
  try {
    const v = resultSchema.safeParse(JSON.parse(s.trim()));
    return v.success ? v.data : null;
  } catch {
    return null;
  }
}
