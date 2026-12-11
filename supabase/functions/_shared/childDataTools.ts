// Child-data tool registry + dispatcher for the external MCP server
// (`mcp/index.ts`). It is the only caller today; the in-app `chat` function no
// longer uses tools.
//
// Access model (founder decision, 2026-12-10): only a child's owner or an
// active, seat-entitled CO-PARENT may read a child through MCP. Caregivers and
// viewers may not, even though in-app RLS lets them read. The dispatcher
// enforces that with `mcp_can_read_child` (SECURITY DEFINER, pinned to
// auth.uid()) before every child-scoped RPC, and `list_accessible_children`
// applies the same helper in SQL. A child the caller may not read through MCP
// gets exactly the same "not found" result as a child id that doesn't exist.
//
// The Supabase client passed in MUST be user-scoped (a minted user JWT), so the
// SECURITY INVOKER RPCs run under RLS as well.
//
// Error discipline: tool errors are fixed strings from TOOL_ERRORS. Postgres
// messages, RPC names and the caller's input are logged with console.error and
// never returned to the assistant.

// Structural subset of SupabaseClient this module uses. Declared locally (not
// imported from esm.sh) so vitest can import the module; a supabase-js client
// satisfies it.
export interface RpcCapableClient {
  rpc(fn: string, args?: unknown): PromiseLike<{ data: unknown; error: unknown }>;
}

export type ToolName =
  | "list_accessible_children"
  | "get_child_profile"
  | "get_recent_sleep"
  | "get_recent_feeds"
  | "get_recent_diapers"
  | "get_growth"
  | "get_milestones"
  | "get_illnesses"
  | "get_vaccinations"
  | "get_allergens"
  | "get_food_avoidances"
  | "get_summary";

export interface AnthropicTool {
  name: ToolName;
  description: string;
  input_schema: {
    type: "object";
    properties: Record<string, unknown>;
    required?: string[];
  };
}

export interface ToolDispatchResult {
  ok: boolean;
  content: string; // JSON-stringified payload OR a fixed error message
  is_error?: boolean;
}

export const TOOL_ERRORS = {
  unknownTool: "Unknown tool.",
  invalidArguments:
    "Invalid arguments. Check the tool's input schema and try again.",
  notFound:
    "Child not found. Call list_accessible_children to see the children you can read.",
  failed: "Could not read that data right now. Try again shortly.",
} as const;

// ---------------------------------------------------------------------------
// Tool schemas. Descriptions list only the fields each RPC returns.
// ---------------------------------------------------------------------------

const CHILD_ID_PROP = {
  type: "string",
  format: "uuid",
  description: "The child's id, from list_accessible_children.",
} as const;

const HOURS_PROP = {
  type: "integer",
  description: "How many hours back to look (1 to 720). Defaults to 48.",
  minimum: 1,
  maximum: 720,
} as const;

export const CHILD_DATA_TOOLS: AnthropicTool[] = [
  {
    name: "list_accessible_children",
    description:
      "Lists the children you can read: your own and any you co-parent. Each has id, name, gender, date_of_birth, age_in_days, is_premature, is_expected, due_date and next_appointment. Call this first to find a child's id.",
    input_schema: { type: "object", properties: {}, required: [] },
  },
  {
    name: "get_child_profile",
    description:
      "One child's profile: name, gender, date_of_birth, age_in_days, is_premature, is_expected, birth_weight_oz, discharge_weight_oz, next_appointment, photo_url, interests, temperament, day_start_time and night_start_time.",
    input_schema: {
      type: "object",
      properties: { child_id: CHILD_ID_PROP },
      required: ["child_id"],
    },
  },
  {
    name: "get_recent_sleep",
    description:
      "Sleep entries from the last N hours, newest first. Each has started_at, ended_at (null while sleeping), duration_minutes, sleep_type ('nap' or 'night'), quality and notes.",
    input_schema: {
      type: "object",
      properties: { child_id: CHILD_ID_PROP, hours: HOURS_PROP },
      required: ["child_id"],
    },
  },
  {
    name: "get_recent_feeds",
    description:
      "Feeding entries from the last N hours, newest first. Each has logged_at, feeding_type ('breast' = nursing, 'bottle_breast_milk', 'bottle_formula', 'pump' = pumping with no infant intake, 'solid'), side, duration_minutes (plus _left/_right), amount_oz (plus _left/_right), food_description, food_category, food_slug, reaction_noted, reaction_description and notes.",
    input_schema: {
      type: "object",
      properties: { child_id: CHILD_ID_PROP, hours: HOURS_PROP },
      required: ["child_id"],
    },
  },
  {
    name: "get_recent_diapers",
    description:
      "Diaper entries from the last N hours, newest first. Each has logged_at, diaper_type ('wet', 'dirty', or 'both'), color, consistency, flag_for_attention and notes.",
    input_schema: {
      type: "object",
      properties: { child_id: CHILD_ID_PROP, hours: HOURS_PROP },
      required: ["child_id"],
    },
  },
  {
    name: "get_growth",
    description:
      "Every growth measurement, oldest first. Each has logged_at, weight_oz, length_cm, head_circumference_cm, is_pediatrician_visit and notes.",
    input_schema: {
      type: "object",
      properties: { child_id: CHILD_ID_PROP },
      required: ["child_id"],
    },
  },
  {
    name: "get_milestones",
    description:
      "Milestones in three groups: achieved (speech and language milestones marked complete), custom (milestones the parent added), and flagged (milestones the app has raised for a closer look). status='achieved' returns achieved and custom; status='flagged' returns flagged; omit status for all three.",
    input_schema: {
      type: "object",
      properties: {
        child_id: CHILD_ID_PROP,
        status: {
          type: "string",
          description: "Optional: 'achieved' or 'flagged'.",
          enum: ["achieved", "flagged"],
        },
      },
      required: ["child_id"],
    },
  },
  {
    name: "get_illnesses",
    description:
      "Illnesses, newest first. Each has illness_name, start_date, end_date (null = ongoing), notes and medications (medication_name, dose, frequency, start_date, end_date, notes). active_only=true returns only ongoing illnesses.",
    input_schema: {
      type: "object",
      properties: {
        child_id: CHILD_ID_PROP,
        active_only: {
          type: "boolean",
          description: "If true, only ongoing illnesses.",
        },
      },
      required: ["child_id"],
    },
  },
  {
    name: "get_vaccinations",
    description:
      "Vaccination records: vaccine_name, date_administered, next_due_date, provider_name, declined and lot_number. upcoming_only=true returns only doses due today or later.",
    input_schema: {
      type: "object",
      properties: {
        child_id: CHILD_ID_PROP,
        upcoming_only: {
          type: "boolean",
          description: "If true, only doses with next_due_date today or later.",
        },
      },
      required: ["child_id"],
    },
  },
  {
    name: "get_allergens",
    description:
      "Allergen introductions with their exposures and any reactions. Each has allergen_name, allergen_category, status (not_started, in_progress, completed and so on), is_high_risk, pediatrician_cleared, dates, notes, exposures and reactions. completed means the parent signed the allergen off as introduced and it is now served regularly; exposures numbered 3 or higher are those regular servings. Sign-off is the parent's record, not a medical finding.",
    input_schema: {
      type: "object",
      properties: { child_id: CHILD_ID_PROP },
      required: ["child_id"],
    },
  },
  {
    name: "get_food_avoidances",
    description:
      "Foods the family is not offering for now. Each has food_slug (a Grace Flare solids food, e.g. \"sweet-potato\") or custom_food (the parent's own words), reason ('reaction' = the parent noted a reaction; 'preference' = the baby didn't like it), note and dates. A reaction entry is the parent's record, not a diagnosed allergy.",
    input_schema: {
      type: "object",
      properties: { child_id: CHILD_ID_PROP },
      required: ["child_id"],
    },
  },
  {
    name: "get_summary",
    description:
      "Totals over the last N days: sleep minutes and longest stretch, feed counts by type and total ounces, diaper counts by type, milestones achieved, and milestones flagged in the window.",
    input_schema: {
      type: "object",
      properties: {
        child_id: CHILD_ID_PROP,
        days: {
          type: "integer",
          description: "How many days to total (1 to 90). Defaults to 7.",
          minimum: 1,
          maximum: 90,
        },
      },
      required: ["child_id"],
    },
  },
];

// MCP `tools/list` shape (camelCase inputSchema).
export interface McpTool {
  name: string;
  description: string;
  inputSchema: AnthropicTool["input_schema"];
}

export function toMcpTools(): McpTool[] {
  return CHILD_DATA_TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.input_schema,
  }));
}

const TOOL_BY_NAME: Record<string, AnthropicTool> = Object.fromEntries(
  CHILD_DATA_TOOLS.map((t) => [t.name, t]),
);

// ---------------------------------------------------------------------------
// Input validation. Runs before any RPC.
// ---------------------------------------------------------------------------
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(v: unknown): v is string {
  return typeof v === "string" && UUID_RE.test(v);
}

function clampInt(v: number, min: number, max: number): number {
  return Math.min(Math.max(v, min), max);
}

type Built = { rpcName: string; rpcArgs: Record<string, unknown> } | null;

// Returns the RPC call for a valid input, or null for any invalid input.
// Optional integers must be integers (clamped into range); optional booleans
// must be booleans; enums must match. Unknown extra keys are ignored.
export function buildRpcCall(
  toolName: ToolName,
  args: Record<string, unknown>,
): Built {
  if (toolName === "list_accessible_children") {
    return { rpcName: "list_accessible_children", rpcArgs: {} };
  }

  if (!isUuid(args.child_id)) return null;
  const rpcArgs: Record<string, unknown> = { _child_id: args.child_id };

  const optInt = (key: string, min: number, max: number, rpcKey: string) => {
    const v = args[key];
    if (v === undefined || v === null) return true;
    if (typeof v !== "number" || !Number.isInteger(v)) return false;
    rpcArgs[rpcKey] = clampInt(v, min, max);
    return true;
  };
  const optBool = (key: string, rpcKey: string) => {
    const v = args[key];
    if (v === undefined || v === null) return true;
    if (typeof v !== "boolean") return false;
    rpcArgs[rpcKey] = v;
    return true;
  };

  switch (toolName) {
    case "get_child_profile":
    case "get_growth":
    case "get_allergens":
    case "get_food_avoidances":
      return { rpcName: toolName, rpcArgs };

    case "get_recent_sleep":
    case "get_recent_feeds":
    case "get_recent_diapers":
      return optInt("hours", 1, 720, "_hours")
        ? { rpcName: toolName, rpcArgs }
        : null;

    case "get_summary":
      return optInt("days", 1, 90, "_days")
        ? { rpcName: toolName, rpcArgs }
        : null;

    case "get_milestones": {
      const s = args.status;
      if (s !== undefined && s !== null) {
        if (s !== "achieved" && s !== "flagged") return null;
        rpcArgs._status = s;
      }
      return { rpcName: toolName, rpcArgs };
    }

    case "get_illnesses":
      return optBool("active_only", "_active_only")
        ? { rpcName: toolName, rpcArgs }
        : null;

    case "get_vaccinations":
      return optBool("upcoming_only", "_upcoming_only")
        ? { rpcName: toolName, rpcArgs }
        : null;

    default: {
      const _exhaustive: never = toolName;
      void _exhaustive;
      return null;
    }
  }
}

// ---------------------------------------------------------------------------
// Dispatcher.
// ---------------------------------------------------------------------------
const fail = (content: string): ToolDispatchResult => ({
  ok: false,
  is_error: true,
  content,
});

export async function dispatchChildDataTool(
  supabase: RpcCapableClient,
  toolName: string,
  rawArgs: unknown,
): Promise<ToolDispatchResult> {
  if (!Object.prototype.hasOwnProperty.call(TOOL_BY_NAME, toolName)) {
    return fail(TOOL_ERRORS.unknownTool);
  }
  const args =
    rawArgs && typeof rawArgs === "object" && !Array.isArray(rawArgs)
      ? (rawArgs as Record<string, unknown>)
      : rawArgs === undefined || rawArgs === null
      ? {}
      : null;
  if (!args) return fail(TOOL_ERRORS.invalidArguments);

  const call = buildRpcCall(toolName as ToolName, args);
  if (!call) return fail(TOOL_ERRORS.invalidArguments);

  try {
    // Co-parent-only gate for every child-scoped tool. A foreign, archived,
    // caregiver-only or viewer-only child all land on the same notFound.
    if ("_child_id" in call.rpcArgs) {
      const { data: allowed, error: gateErr } = await supabase.rpc(
        "mcp_can_read_child",
        { _child_id: call.rpcArgs._child_id },
      );
      if (gateErr) {
        console.error(`dispatchChildDataTool[${toolName}] gate error:`, gateErr);
        return fail(TOOL_ERRORS.failed);
      }
      if (allowed !== true) return fail(TOOL_ERRORS.notFound);
    }

    const { data, error } = await supabase.rpc(call.rpcName, call.rpcArgs);
    if (error) {
      console.error(`dispatchChildDataTool[${toolName}] RPC error:`, error);
      return fail(TOOL_ERRORS.failed);
    }
    if (toolName === "get_child_profile" && data == null) {
      return fail(TOOL_ERRORS.notFound);
    }
    return { ok: true, content: JSON.stringify(data ?? null) };
  } catch (err) {
    console.error(`dispatchChildDataTool[${toolName}] threw:`, err);
    return fail(TOOL_ERRORS.failed);
  }
}
