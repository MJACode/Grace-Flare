import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { FinancialTab } from "@/components/records/FinancialTab";

type Row = Record<string, unknown>;

const db = vi.hoisted(() => ({
  finder: null as Row | null,
  status: [] as Row[],
  gifts: [] as Row[],
  sponsors: [] as Row[],
  legacy: false,
  selects: [] as string[],
  writes: [] as { table: string; op: string; payload?: unknown; filters: [string, unknown][] }[],
  child: {
    id: "c1",
    name: "Lulu Rose",
    parent_id: "owner-1",
    date_of_birth: "2026-03-01",
    due_date: null as string | null,
    is_expected: false,
  },
  hasPlus: true,
}));

vi.mock("@/hooks/useChildren", () => ({ useChildren: () => ({ activeChild: db.child }) }));
vi.mock("@/hooks/useCurrentRole", () => ({
  useCurrentRoleQuery: () => ({ role: "parent", isResolved: true, caregiverCoach: false }),
}));
vi.mock("@/hooks/usePremium", () => ({
  useChildOwnerPremium: () => ({ isChildOwnerPremium: db.hasPlus, isLoading: false }),
}));
vi.mock("@/components/financial/GiftSection", () => ({
  GiftSection: ({ contributionUrl }: { contributionUrl?: string | null }) => (
    <div data-testid="gift-section">{contributionUrl ?? "no-link"}</div>
  ),
}));

const NEW_COLUMNS = /\b(status|control_ok)\b/;

const toastMock = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/use-toast", () => ({ toast: toastMock, useToast: () => ({ toast: toastMock, toasts: [] }) }));

const SSN_KEY = "gf.finder.citizenSsn.c1";

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: (table: string) => {
      let op = "select";
      let cols = "";
      let payload: Row | undefined;
      const filters: [string, unknown][] = [];
      const self: Record<string, unknown> = {};
      const result = () => {
        if (op === "select" && db.legacy && NEW_COLUMNS.test(cols)) {
          return { data: null, error: { code: "42703", message: "column does not exist" } };
        }
        if (table === "child_finance_finder") {
          if (op === "upsert") {
            db.finder = { ...payload };
            return { data: [{ child_id: "c1" }], error: null };
          }
          return { data: db.finder, error: null };
        }
        if (table === "child_account_status") {
          const key = filters.find(([c]) => c === "account_key")?.[1] ?? payload?.account_key;
          if (op === "upsert") {
            db.status = [...db.status.filter((r) => r.account_key !== key), { ...payload }];
            return { data: [{ account_key: key }], error: null };
          }
          if (op === "delete") {
            const hit = db.status.filter((r) => r.account_key === key);
            db.status = db.status.filter((r) => r.account_key !== key);
            return { data: hit.map((r) => ({ account_key: r.account_key })), error: null };
          }
          if (op === "update") {
            const hit = db.status.filter((r) => r.account_key === key && r.status === "opened");
            hit.forEach((r) => Object.assign(r, payload));
            return { data: hit.map((r) => ({ account_key: r.account_key })), error: null };
          }
          return { data: db.status, error: null };
        }
        if (table === "gifts") return { data: db.gifts, error: null };
        if (table === "finance_account_sponsors") return { data: db.sponsors, error: null };
        return { data: [], error: null };
      };
      const record = () => {
        if (op !== "select") db.writes.push({ table, op, payload, filters });
      };
      self.select = (c: string) => {
        if (op === "select") {
          cols = c;
          db.selects.push(c);
        }
        return self;
      };
      self.eq = (c: string, v: unknown) => {
        filters.push([c, v]);
        return self;
      };
      self.order = () => self;
      self.upsert = (p: Row) => {
        op = "upsert";
        payload = p;
        return self;
      };
      self.update = (p: Row) => {
        op = "update";
        payload = p;
        return self;
      };
      self.delete = () => {
        op = "delete";
        return self;
      };
      self.maybeSingle = async () => {
        record();
        return result();
      };
      self.then = (resolve: (v: unknown) => void, reject: (e: unknown) => void) => {
        record();
        return Promise.resolve(result()).then(resolve, reject);
      };
      return self;
    },
  },
}));

function renderTab() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <FinancialTab />
    </QueryClientProvider>,
  );
}

const statusRow = (account_key: string, status: "opened" | "skipped", extra: Row = {}) => ({
  account_key,
  status,
  plan_name: null,
  gift_code: null,
  contribution_url: null,
  ...extra,
});

function cardNames(group: HTMLElement) {
  return within(group)
    .getAllByText(/^(Trump Account|529 education savings|Custodial account \(UGMA\/UTMA\)|High-yield savings|Coverdell ESA|Custodial Roth IRA)$/)
    .map((el) => el.firstChild?.textContent);
}

const groupOf = (heading: string) => screen.getByRole("heading", { name: heading }).parentElement as HTMLElement;

beforeEach(() => {
  db.finder = null;
  db.status = [];
  db.gifts = [];
  db.sponsors = [];
  db.legacy = false;
  db.writes = [];
  db.selects = [];
  db.hasPlus = true;
  db.child = { ...db.child, date_of_birth: "2026-03-01", due_date: null, is_expected: false };
  toastMock.mockClear();
  localStorage.clear();
});

afterEach(() => {
  // The citizenship answer must never reach Supabase, on any write.
  for (const w of db.writes) expect(JSON.stringify(w.payload ?? {})).not.toMatch(/citizen/);
  for (const cols of db.selects) expect(cols).not.toMatch(/citizen/);
});

describe("FinancialTab accounts", () => {
  it("walks the four finder questions with Back, then ranks the one list", async () => {
    renderTab();
    expect(await screen.findByText("Question 1 of 4")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Anything" }));

    expect(screen.getByText("Question 2 of 4")).toBeInTheDocument();
    expect(screen.getByText("Is it OK if Lulu controls the money at 18 to 21?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Back/ }));
    expect(screen.getByText("Question 1 of 4")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Anything" }));
    fireEvent.click(screen.getByRole("button", { name: "I'd rather keep control" }));

    expect(screen.getByText("Question 3 of 4")).toBeInTheDocument();
    expect(screen.getByText("Is Lulu a U.S. citizen with a Social Security number?")).toBeInTheDocument();
    expect(screen.getByText("We don't ask for the number, and this answer stays on this phone.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "No" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Not sure" }));

    expect(screen.getByText("Question 4 of 4")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Back/ }));
    expect(screen.getByText("Question 3 of 4")).toBeInTheDocument();
    // A born baby still waiting on an SSN keeps the Trump Account in place.
    fireEvent.click(screen.getByRole("button", { name: "Not yet" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));

    await waitFor(() => expect(db.finder).not.toBeNull());
    expect(db.finder).toEqual({
      child_id: "c1",
      goal: "anything",
      family_contributes: true,
      control_ok: false,
    });
    expect(localStorage.getItem(SSN_KEY)).toBe("not_sure");

    const list = groupOf("To look into");
    expect(cardNames(list)).toEqual([
      "Trump Account",
      "529 education savings",
      "High-yield savings",
      "Coverdell ESA",
      "Custodial account (UGMA/UTMA)",
      "Custodial Roth IRA",
    ]);
    expect(within(list).getByText(/if Lulu is a U.S. citizen with a Social Security number/)).toBeInTheDocument();
    expect(within(list).getByText("Lulu takes control at 18–21.")).toBeInTheDocument();
    // The top two get the full recommendation block, the rest stay compact.
    expect(within(list).getAllByText("What you'll need")).toHaveLength(2);
    expect(screen.getByText("0 of 6 decided")).toBeInTheDocument();
    expect(screen.queryByText("Other accounts")).not.toBeInTheDocument();
  });

  it("phrases the citizenship question for an expected baby", async () => {
    db.child = { ...db.child, is_expected: true, due_date: "2027-01-10" };
    renderTab();
    fireEvent.click(await screen.findByRole("button", { name: "Education" }));
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(screen.getByText("Will Lulu be a U.S. citizen with a Social Security number?")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Not yet" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "No" }));
    fireEvent.click(screen.getByRole("button", { name: "No" }));

    await waitFor(() => expect(localStorage.getItem(SSN_KEY)).toBe("no"));
    const names = cardNames(groupOf("To look into"));
    expect(names[names.length - 1]).toBe("Trump Account");
    expect(screen.getByText("Needs a Social Security number, so it's not one for now.")).toBeInTheDocument();
  });

  it("ranks from this device's citizenship answer", async () => {
    db.finder = { goal: "education", family_contributes: true, control_ok: true };
    localStorage.setItem(SSN_KEY, "yes");
    renderTab();
    expect(await screen.findByText("May qualify for a $1,000 Treasury deposit.")).toBeInTheDocument();
  });

  it("reads a missing citizenship answer (a co-parent's phone) as not sure", async () => {
    db.finder = { goal: "education", family_contributes: true, control_ok: true };
    localStorage.setItem("gf.finder.citizenSsn.other-child", "no");
    renderTab();
    expect(await screen.findByText(/if Lulu is a U.S. citizen with a Social Security number/)).toBeInTheDocument();
    expect(cardNames(groupOf("To look into"))[0]).toBe("Trump Account");
    expect(screen.getByText("$1,000 Treasury deposit")).toBeInTheDocument();
  });

  it("keeps answers from the older finder without asking again", async () => {
    db.finder = { goal: "education", family_contributes: false, control_ok: null };
    renderTab();
    expect(await screen.findByRole("button", { name: "Change answers" })).toBeInTheDocument();
    expect(screen.queryByText(/Question \d of 4/)).not.toBeInTheDocument();
    expect(cardNames(groupOf("To look into"))[0]).toBe("Trump Account");
  });

  it("Not for us folds an account into the collapsed group, and Bring back restores it", async () => {
    db.finder = { goal: "education", family_contributes: true, control_ok: true };
    db.status = [statusRow("hysa", "opened")];
    renderTab();
    await screen.findByText("1 of 6 decided");
    expect(cardNames(groupOf("Opened"))).toEqual(["High-yield savings"]);

    fireEvent.click(screen.getByRole("button", { name: "Not for us: Coverdell ESA" }));

    const trigger = await screen.findByRole("button", { name: "Not for us (1)" });
    expect(db.status.find((r) => r.account_key === "esa")).toMatchObject({ status: "skipped" });
    expect(screen.getByText("2 of 6 decided")).toBeInTheDocument();
    expect(cardNames(groupOf("To look into"))).not.toContain("Coverdell ESA");

    fireEvent.click(trigger);
    fireEvent.click(await screen.findByRole("button", { name: "Bring back Coverdell ESA" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: /Not for us \(/ })).not.toBeInTheDocument());
    expect(db.status.find((r) => r.account_key === "esa")).toBeUndefined();
    expect(cardNames(groupOf("To look into"))).toContain("Coverdell ESA");
  });

  it("offers the family follow-up after opening a 529, saves it, and shows it on the card", async () => {
    db.finder = { goal: "education", family_contributes: true, control_ok: true };
    renderTab();
    await screen.findByText("0 of 6 decided");

    fireEvent.click(screen.getByRole("button", { name: "I opened this: 529 education savings" }));
    expect(await screen.findByText("Want family to give to it?")).toBeInTheDocument();
    expect(db.status.find((r) => r.account_key === "529")).toMatchObject({ status: "opened" });

    fireEvent.change(screen.getByLabelText("Plan name"), { target: { value: "  NY 529 Direct Plan " } });
    fireEvent.change(screen.getByLabelText("Gift code"), { target: { value: "AB 12" } });
    fireEvent.change(screen.getByLabelText("Contribution link"), { target: { value: "http://example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText(/4 to 40 letters/)).toBeInTheDocument();
    expect(screen.getByText(/starting with https/)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Check the gift code to save.");
    expect(screen.getByLabelText("Gift code")).toHaveAccessibleDescription(/4 to 40 letters/);
    await waitFor(() => expect(screen.getByLabelText("Gift code")).toHaveFocus());
    expect(db.writes.filter((w) => w.op === "update")).toHaveLength(0);

    fireEvent.change(screen.getByLabelText("Gift code"), { target: { value: "AB12-CD" } });
    fireEvent.change(screen.getByLabelText("Contribution link"), { target: { value: " https://ugift529.com/x " } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(screen.queryByText("Want family to give to it?")).not.toBeInTheDocument());
    expect(db.writes.find((w) => w.op === "update")?.payload).toEqual({
      plan_name: "NY 529 Direct Plan",
      gift_code: "AB12-CD",
      contribution_url: "https://ugift529.com/x",
    });
    expect(await screen.findByText("NY 529 Direct Plan · gift code saved · contribution link saved")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit 529 education savings details" })).toBeInTheDocument();
    expect(screen.getByTestId("gift-section")).toHaveTextContent("https://ugift529.com/x");
  });

  it("explains a details save that hit an account changed on another device", async () => {
    db.finder = { goal: "education", family_contributes: true, control_ok: true };
    db.status = [statusRow("529", "opened")];
    renderTab();
    fireEvent.click(await screen.findByRole("button", { name: "Add 529 education savings details" }));
    fireEvent.change(await screen.findByLabelText("Plan name"), { target: { value: "NY 529" } });
    // Undone on the co-parent's phone while this sheet was open.
    db.status = [];
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(toastMock).toHaveBeenCalledWith({
        title: "Details weren't saved",
        description: "This account changed on another device. Refresh and try again.",
        variant: "destructive",
      }),
    );
    expect(JSON.stringify(toastMock.mock.calls)).not.toMatch(/shared with parents and co-parents/);
  });

  it("Skip closes the follow-up without saving", async () => {
    db.finder = { goal: "anything", family_contributes: true, control_ok: true };
    renderTab();
    await screen.findByText("0 of 6 decided");
    fireEvent.click(screen.getByRole("button", { name: "I opened this: Custodial account (UGMA/UTMA)" }));
    expect(await screen.findByText("Want family to give to it?")).toBeInTheDocument();
    expect(screen.queryByLabelText("Gift code")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    await waitFor(() => expect(screen.queryByText("Want family to give to it?")).not.toBeInTheDocument());
    expect(db.writes.filter((w) => w.op === "update")).toHaveLength(0);
  });

  it("swaps the Trump $1,000 callout for the family-gift total once opened", async () => {
    db.finder = { goal: "education", family_contributes: true, control_ok: true };
    db.status = [statusRow("trump", "opened")];
    db.gifts = [{ id: "g1", amount_cents: 12500, received: true, moved: false, source: "manual", viewed_at: null, created_at: new Date().toISOString() }];
    renderTab();
    expect(await screen.findByText("Family gifts this year: $125 recorded of the $5,000 cap")).toBeInTheDocument();
    expect(screen.getByText(/Gifts made outside Grace Flare aren't counted/)).toBeInTheDocument();
    expect(screen.queryByText("$1,000 Treasury deposit")).not.toBeInTheDocument();
  });

  it("shows the $1,000 callout while the Trump Account isn't opened", async () => {
    db.finder = { goal: "education", family_contributes: true, control_ok: true };
    renderTab();
    expect(await screen.findByText("$1,000 Treasury deposit")).toBeInTheDocument();
  });

  it("falls back to the old columns before the migration lands, and hides what can't save", async () => {
    db.legacy = true;
    db.finder = { goal: "education", family_contributes: true };
    db.status = [{ account_key: "529" }];
    renderTab();
    expect(await screen.findByText("1 of 6 decided")).toBeInTheDocument();
    expect(cardNames(groupOf("Opened"))).toEqual(["529 education savings"]);
    expect(screen.queryByRole("button", { name: /^Not for us/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /^I opened this/ }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /details$/ })).not.toBeInTheDocument();
  });
});

describe("sponsored links", () => {
  const sponsor = {
    id: "s1",
    account_key: "hysa",
    firm_name: "Acme Bank",
    cta_label: "Open with Acme Bank",
    cta_url: "https://acme.example/open",
    disclosure: null,
    is_active: true,
  };

  it("show on the neutral list before the finder is answered", async () => {
    db.sponsors = [sponsor];
    renderTab();
    expect(await screen.findByRole("link", { name: /Open with Acme Bank, ad/ })).toBeInTheDocument();
  });

  it("never show once the list is ranked by the finder", async () => {
    db.sponsors = [sponsor];
    db.finder = { goal: "education", family_contributes: true, control_ok: true };
    renderTab();
    await screen.findByText(/of 6 decided/);
    expect(screen.queryByRole("link", { name: /Acme Bank/ })).not.toBeInTheDocument();
  });

  it("stay hidden while saved answers are being changed", async () => {
    db.sponsors = [sponsor];
    db.finder = { goal: "education", family_contributes: true, control_ok: true };
    renderTab();
    fireEvent.click(await screen.findByRole("button", { name: "Change answers" }));
    expect(await screen.findByText("Question 1 of 4")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Acme Bank/ })).not.toBeInTheDocument();
  });
});
