"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

type Category = "Needs" | "Wants";
type Payment = "Main account" | "Credit card";
type Tab = "home" | "activity" | "plan";
type Sheet = "expense" | "income" | "card" | null;
type ActivityKind = "expense" | "income" | "card_due" | "card_payment" | "plan" | "setup";
type ActivityStatus = "completed" | "scheduled";

type Split = { needs: number; wants: number; savings: number };

type Activity = {
  id: string;
  kind: ActivityKind;
  title: string;
  amount: number;
  activityDate: string;
  createdAt: string;
  status: ActivityStatus;
  category?: Category;
  payment?: Payment;
  scheduledFor?: string;
  detail?: string;
};

type LegacyTransaction = {
  id?: string;
  note?: string;
  amount?: number;
  category?: Category;
  payment?: Payment;
  date?: string;
};

type BudgetState = {
  configured: boolean;
  mainBalance: number;
  savingsBalance: number;
  cardBalance: number;
  needsRemaining: number;
  wantsRemaining: number;
  savingsRemaining: number;
  needsPlan: number;
  wantsPlan: number;
  savingsPlan: number;
  needsPercent: number;
  wantsPercent: number;
  savingsPercent: number;
  activities: Activity[];
};

const DEFAULT_SPLIT: Split = { needs: 60, wants: 20, savings: 20 };

const STARTER_STATE: BudgetState = {
  configured: false,
  mainBalance: 0,
  savingsBalance: 0,
  cardBalance: 0,
  needsRemaining: 0,
  wantsRemaining: 0,
  savingsRemaining: 0,
  needsPlan: 1,
  wantsPlan: 1,
  savingsPlan: 1,
  needsPercent: DEFAULT_SPLIT.needs,
  wantsPercent: DEFAULT_SPLIT.wants,
  savingsPercent: DEFAULT_SPLIT.savings,
  activities: [],
};

const peso = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

const dateFormatter = new Intl.DateTimeFormat("en-PH", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function formatPeso(value: number) {
  return peso.format(value).replace("PHP", "₱");
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}

function splitTotal(split: Split) {
  return roundMoney(split.needs + split.wants + split.savings);
}

function allocation(amount: number, percent: number) {
  return roundMoney(amount * (percent / 100));
}

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatDate(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map(Number);
  if (!year || !month || !day) return dateKey;
  return dateFormatter.format(new Date(year, month - 1, day));
}

function newActivity(values: Omit<Activity, "id" | "createdAt">): Activity {
  return { id: crypto.randomUUID(), createdAt: new Date().toISOString(), ...values };
}

function applyCompletedExpense(state: BudgetState, activity: Activity): BudgetState {
  return {
    ...state,
    mainBalance: activity.payment === "Main account" ? state.mainBalance - activity.amount : state.mainBalance,
    cardBalance: activity.payment === "Credit card" ? state.cardBalance + activity.amount : state.cardBalance,
    needsRemaining: activity.category === "Needs" ? state.needsRemaining - activity.amount : state.needsRemaining,
    wantsRemaining: activity.category === "Wants" ? state.wantsRemaining - activity.amount : state.wantsRemaining,
  };
}

function processDueExpenses(state: BudgetState): BudgetState {
  const today = localDateKey();
  const dueIds = new Set(
    state.activities
      .filter((item) => item.kind === "expense" && item.status === "scheduled" && (item.scheduledFor || item.activityDate) <= today)
      .map((item) => item.id),
  );
  if (!dueIds.size) return state;

  let next = { ...state };
  for (const activity of state.activities) {
    if (dueIds.has(activity.id)) next = applyCompletedExpense(next, activity);
  }
  return {
    ...next,
    activities: state.activities.map((item) =>
      dueIds.has(item.id)
        ? { ...item, status: "completed" as const, activityDate: item.scheduledFor || item.activityDate }
        : item,
    ),
  };
}

function normalizeState(value: Partial<BudgetState> & { transactions?: LegacyTransaction[] }): BudgetState {
  const mainBalance = Number(value.mainBalance) || 0;
  const needsPercent = Number.isFinite(value.needsPercent) ? Number(value.needsPercent) : DEFAULT_SPLIT.needs;
  const wantsPercent = Number.isFinite(value.wantsPercent) ? Number(value.wantsPercent) : DEFAULT_SPLIT.wants;
  const savingsPercent = Number.isFinite(value.savingsPercent) ? Number(value.savingsPercent) : DEFAULT_SPLIT.savings;
  const migratedSavingsPlan = allocation(mainBalance, savingsPercent);
  const migrationDate = localDateKey();
  const existingActivities = Array.isArray(value.activities) ? value.activities : [];
  const legacyActivities: Activity[] = existingActivities.length
    ? []
    : (value.transactions || []).map((item, index) => ({
        id: item.id || `legacy-${index}`,
        kind: "expense",
        title: item.note || "Expense",
        amount: Number(item.amount) || 0,
        category: item.category || "Needs",
        payment: item.payment || "Main account",
        activityDate: migrationDate,
        createdAt: new Date().toISOString(),
        status: "completed",
        detail: "Imported from an older app version",
      }));

  return processDueExpenses({
    ...STARTER_STATE,
    ...value,
    mainBalance,
    needsPercent,
    wantsPercent,
    savingsPercent,
    savingsPlan: Number.isFinite(value.savingsPlan) ? Number(value.savingsPlan) : Math.max(migratedSavingsPlan, 1),
    savingsRemaining: Number.isFinite(value.savingsRemaining) ? Number(value.savingsRemaining) : migratedSavingsPlan,
    activities: existingActivities.length ? existingActivities : legacyActivities,
  });
}

export default function BudgetApp() {
  const [data, setData] = useState<BudgetState>(STARTER_STATE);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>("home");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [notice, setNotice] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [expenseDate, setExpenseDate] = useState("");
  const [category, setCategory] = useState<Category>("Needs");
  const [payment, setPayment] = useState<Payment>("Main account");
  const [undoStack, setUndoStack] = useState<BudgetState[]>([]);
  const [setup, setSetup] = useState({ main: "", savings: "", card: "" });
  const [setupSplit, setSetupSplit] = useState<Split>(DEFAULT_SPLIT);
  const [planSplit, setPlanSplit] = useState<Split>(DEFAULT_SPLIT);

  useEffect(() => {
    const saved = window.localStorage.getItem("peso-pocket-v1");
    if (saved) {
      try {
        const normalized = normalizeState(JSON.parse(saved));
        setData(normalized);
        setPlanSplit({ needs: normalized.needsPercent, wants: normalized.wantsPercent, savings: normalized.savingsPercent });
      } catch {
        setData(STARTER_STATE);
      }
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (loaded) window.localStorage.setItem("peso-pocket-v1", JSON.stringify(data));
  }, [data, loaded]);

  useEffect(() => {
    function processWhenVisible() {
      if (document.visibilityState !== "visible") return;
      setData((current) => processDueExpenses(current));
    }
    document.addEventListener("visibilitychange", processWhenVisible);
    window.addEventListener("focus", processWhenVisible);
    return () => {
      document.removeEventListener("visibilitychange", processWhenVisible);
      window.removeEventListener("focus", processWhenVisible);
    };
  }, []);

  useEffect(() => {
    const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
    if ("serviceWorker" in navigator) navigator.serviceWorker.register(`${basePath}/sw.js`).catch(() => undefined);
  }, []);

  const spendable = data.mainBalance - data.cardBalance - data.savingsRemaining;
  const total = data.mainBalance + data.savingsBalance - data.cardBalance;
  const needsProgress = Math.max(0, Math.min(100, (data.needsRemaining / data.needsPlan) * 100));
  const wantsProgress = Math.max(0, Math.min(100, (data.wantsRemaining / data.wantsPlan) * 100));
  const savingsProgress = Math.max(0, Math.min(100, (data.savingsRemaining / data.savingsPlan) * 100));
  const shownActivities = useMemo(() => data.activities.slice(0, tab === "home" ? 4 : undefined), [data.activities, tab]);
  const scheduledCount = data.activities.filter((item) => item.status === "scheduled").length;

  function showNotice(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 2600);
  }

  function commitData(updater: (current: BudgetState) => BudgetState) {
    setUndoStack((history) => [data, ...history].slice(0, 20));
    setData(updater(data));
  }

  function undoLastChange() {
    const previous = undoStack[0];
    if (!previous) return;
    setData(previous);
    setPlanSplit({ needs: previous.needsPercent, wants: previous.wantsPercent, savings: previous.savingsPercent });
    setUndoStack((history) => history.slice(1));
    showNotice("Last money change undone");
  }

  function addExpense(event: FormEvent) {
    event.preventDefault();
    const numericAmount = Number(amount);
    const selectedDate = expenseDate || localDateKey();
    if (!numericAmount || numericAmount <= 0 || !note.trim()) return;
    const scheduled = selectedDate > localDateKey();
    const activity = newActivity({
      kind: "expense",
      title: note.trim(),
      amount: numericAmount,
      category,
      payment,
      activityDate: selectedDate,
      scheduledFor: scheduled ? selectedDate : undefined,
      status: scheduled ? "scheduled" : "completed",
    });
    commitData((current) => {
      const withActivity = { ...current, activities: [activity, ...current.activities] };
      return scheduled ? withActivity : applyCompletedExpense(withActivity, activity);
    });
    closeSheet();
    showNotice(scheduled ? `Expense scheduled for ${formatDate(selectedDate)}` : "Expense saved");
  }

  function addMainBalance(event: FormEvent) {
    event.preventDefault();
    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0) return;
    commitData((current) => {
      const needsAdded = allocation(numericAmount, current.needsPercent);
      const wantsAdded = allocation(numericAmount, current.wantsPercent);
      const savingsAdded = allocation(numericAmount, current.savingsPercent);
      const activity = newActivity({
        kind: "income",
        title: note.trim() || "Money added",
        amount: numericAmount,
        activityDate: localDateKey(),
        status: "completed",
        detail: `${current.needsPercent}% needs · ${current.wantsPercent}% wants · ${current.savingsPercent}% savings`,
      });
      return {
        ...current,
        mainBalance: current.mainBalance + numericAmount,
        needsPlan: current.needsPlan + needsAdded,
        needsRemaining: current.needsRemaining + needsAdded,
        wantsPlan: current.wantsPlan + wantsAdded,
        wantsRemaining: current.wantsRemaining + wantsAdded,
        savingsPlan: current.savingsPlan + savingsAdded,
        savingsRemaining: current.savingsRemaining + savingsAdded,
        activities: [activity, ...current.activities],
      };
    });
    closeSheet();
    showNotice("Money added and allocated");
  }

  function addCardDue(event: FormEvent) {
    event.preventDefault();
    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0) return;
    commitData((current) => ({
      ...current,
      cardBalance: current.cardBalance + numericAmount,
      activities: [newActivity({ kind: "card_due", title: note.trim() || "Credit card due added", amount: numericAmount, activityDate: localDateKey(), status: "completed" }), ...current.activities],
    }));
    closeSheet();
    showNotice("Credit card due added");
  }

  function payCard() {
    if (data.cardBalance <= 0) return;
    const paymentAmount = data.cardBalance;
    commitData((current) => ({
      ...current,
      mainBalance: current.mainBalance - paymentAmount,
      cardBalance: 0,
      activities: [newActivity({ kind: "card_payment", title: "Credit card paid", amount: paymentAmount, activityDate: localDateKey(), status: "completed" }), ...current.activities],
    }));
    showNotice(`${formatPeso(paymentAmount)} card payment recorded`);
  }

  function applyPlan() {
    if (splitTotal(planSplit) !== 100) return;
    commitData((current) => {
      const needsSpent = Math.max(0, current.needsPlan - current.needsRemaining);
      const wantsSpent = Math.max(0, current.wantsPlan - current.wantsRemaining);
      const savingsSetAside = Math.max(0, current.savingsPlan - current.savingsRemaining);
      const needsPlan = allocation(current.mainBalance, planSplit.needs);
      const wantsPlan = allocation(current.mainBalance, planSplit.wants);
      const savingsPlan = allocation(current.mainBalance, planSplit.savings);
      return {
        ...current,
        needsPercent: planSplit.needs,
        wantsPercent: planSplit.wants,
        savingsPercent: planSplit.savings,
        needsPlan: Math.max(needsPlan, 1),
        wantsPlan: Math.max(wantsPlan, 1),
        savingsPlan: Math.max(savingsPlan, 1),
        needsRemaining: Math.max(0, needsPlan - needsSpent),
        wantsRemaining: Math.max(0, wantsPlan - wantsSpent),
        savingsRemaining: Math.max(0, savingsPlan - savingsSetAside),
        activities: [newActivity({ kind: "plan", title: "Budget split updated", amount: 0, activityDate: localDateKey(), status: "completed", detail: `${planSplit.needs}% needs · ${planSplit.wants}% wants · ${planSplit.savings}% savings` }), ...current.activities],
      };
    });
    showNotice("Budget percentages applied");
  }

  function resetData() {
    if (!window.confirm("Clear all budget data from this device?")) return;
    commitData(() => STARTER_STATE);
    showNotice("Budget data cleared");
  }

  function completeSetup(event: FormEvent) {
    event.preventDefault();
    if (splitTotal(setupSplit) !== 100) return;
    const main = Number(setup.main) || 0;
    const savings = Number(setup.savings) || 0;
    const card = Number(setup.card) || 0;
    const needsPlan = allocation(main, setupSplit.needs);
    const wantsPlan = allocation(main, setupSplit.wants);
    const savingsPlan = allocation(main, setupSplit.savings);
    const setupActivity = newActivity({ kind: "setup", title: "Budget started", amount: main, activityDate: localDateKey(), status: "completed", detail: `${setupSplit.needs}% needs · ${setupSplit.wants}% wants · ${setupSplit.savings}% savings` });
    const nextData: BudgetState = {
      ...STARTER_STATE,
      configured: true,
      mainBalance: main,
      savingsBalance: savings,
      cardBalance: card,
      needsRemaining: needsPlan,
      wantsRemaining: wantsPlan,
      savingsRemaining: savingsPlan,
      needsPlan: Math.max(needsPlan, 1),
      wantsPlan: Math.max(wantsPlan, 1),
      savingsPlan: Math.max(savingsPlan, 1),
      needsPercent: setupSplit.needs,
      wantsPercent: setupSplit.wants,
      savingsPercent: setupSplit.savings,
      activities: [setupActivity],
    };
    setData(nextData);
    setPlanSplit(setupSplit);
  }

  function openSheet(nextSheet: Exclude<Sheet, null>) {
    setAmount("");
    setNote("");
    setExpenseDate(localDateKey());
    setSheet(nextSheet);
  }

  function closeSheet() {
    setAmount("");
    setNote("");
    setExpenseDate("");
    setSheet(null);
  }

  if (!loaded) return <main className="app-shell loading-screen"><span>₱</span></main>;

  if (!data.configured) {
    const setupMain = Number(setup.main) || 0;
    const setupReady = splitTotal(setupSplit) === 100;
    return (
      <main className="app-shell setup-screen">
        <div className="setup-mark">₱</div>
        <p className="eyebrow">PRIVATE BY DESIGN</p>
        <h1>Welcome to<br />Peso Pocket</h1>
        <p className="setup-intro">Enter your balance and Peso Pocket will calculate your needs, wants, and savings automatically.</p>
        <form className="setup-form" onSubmit={completeSetup}>
          <SetupField label="Main bank balance" value={setup.main} onChange={(value) => setSetup({ ...setup, main: value })} />
          <div className="setup-pair">
            <SetupField label="Protected savings" value={setup.savings} onChange={(value) => setSetup({ ...setup, savings: value })} />
            <SetupField label="Credit card due" value={setup.card} onChange={(value) => setSetup({ ...setup, card: value })} />
          </div>
          <SplitEditor value={setupSplit} onChange={setSetupSplit} />
          <AllocationPreview amount={setupMain} split={setupSplit} />
          <button className="save-button" type="submit" disabled={!setupReady}>Start tracking</button>
        </form>
        <p className="privacy-note">No account connection. No financial data is uploaded.</p>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <div><p className="eyebrow">MY MONEY</p><h1>Peso Pocket</h1></div>
        <div className="top-actions">
          <button className="undo-button" onClick={undoLastChange} disabled={!undoStack.length} aria-label="Undo last money change">↶ Undo</button>
          <button className="avatar" aria-label="Personal budget profile">M</button>
        </div>
      </header>

      {tab === "home" && (
        <>
          <section className="balance-card">
            <div className="balance-top"><div><p className="muted-label">Safe to spend</p><strong>{formatPeso(spendable)}</strong></div><span className="balance-mark">₱</span></div>
            <div className="account-row"><div><span>Main account</span><b>{formatPeso(data.mainBalance)}</b></div><div><span>Card due</span><b>{formatPeso(data.cardBalance)}</b></div></div>
            <p className="balance-note">Safe to spend already sets aside your credit card due and planned savings.</p>
          </section>

          <section className="quick-actions">
            <button onClick={() => openSheet("income")}><span>＋</span><div><b>Add money</b><small>Auto-allocate it</small></div></button>
            <button onClick={() => openSheet("card")}><span>▣</span><div><b>Add card due</b><small>Update anytime</small></div></button>
          </section>

          {scheduledCount > 0 && <button className="scheduled-banner" onClick={() => setTab("activity")}><span>◷</span><b>{scheduledCount} scheduled expense{scheduledCount === 1 ? "" : "s"}</b><small>View upcoming</small></button>}

          <section className="section-head"><div><p className="eyebrow">THIS CYCLE</p><h2>Your budget</h2></div><button className="text-button" onClick={() => setTab("plan")}>Edit split</button></section>
          <section className="bucket-grid">
            <BudgetBucket kind="needs" icon="⌂" label="Needs left" amount={data.needsRemaining} progress={needsProgress} percent={data.needsPercent} />
            <BudgetBucket kind="wants" icon="✦" label="Wants left" amount={data.wantsRemaining} progress={wantsProgress} percent={data.wantsPercent} />
            <BudgetBucket kind="savings" icon="↗" label="Savings to set aside" amount={data.savingsRemaining} progress={savingsProgress} percent={data.savingsPercent} />
          </section>
          <section className="savings-strip"><div className="savings-icon">✓</div><div><p>Protected savings</p><strong>{formatPeso(data.savingsBalance)}</strong></div><span>Already separate</span></section>
          <section className="section-head activity-title"><div><p className="eyebrow">LATEST</p><h2>Activity</h2></div><button className="text-button" onClick={() => setTab("activity")}>See all</button></section>
          <ActivityList activities={shownActivities} />
        </>
      )}

      {tab === "activity" && (
        <section className="page-section">
          <p className="eyebrow">YOUR RECORDS</p><h2>Activity</h2>
          <p className="page-intro">Money added, expenses, card changes, payments, and budget updates all appear here with their actual dates.</p>
          <ActivityList activities={shownActivities} />
        </section>
      )}

      {tab === "plan" && (
        <section className="page-section">
          <p className="eyebrow">MAKE IT YOURS</p><h2>Budget plan</h2>
          <p className="page-intro">Choose how every peso in your main balance should be divided. Your split must total 100%.</p>
          <div className="plan-card">
            <SplitEditor value={planSplit} onChange={setPlanSplit} />
            <AllocationPreview amount={data.mainBalance} split={planSplit} />
            <button className="apply-button" onClick={applyPlan} disabled={splitTotal(planSplit) !== 100}>Apply to current balance</button>
            <small className="plan-note">Existing spending is preserved. Undo is available if you change your mind.</small>
          </div>
          <div className="snapshot-card">
            <p>Money snapshot</p>
            <div><span>Main bank balance</span><b>{formatPeso(data.mainBalance)}</b></div>
            <div><span>Savings planned from main</span><b>{formatPeso(data.savingsRemaining)}</b></div>
            <div><span>Protected savings</span><b>{formatPeso(data.savingsBalance)}</b></div>
            <div><span>Credit card due</span><b>−{formatPeso(data.cardBalance)}</b></div>
            <div className="snapshot-total"><span>Total after card</span><b>{formatPeso(total)}</b></div>
          </div>
          {data.cardBalance > 0 && <button className="pay-card" onClick={payCard}><span>Pay credit card</span><b>{formatPeso(data.cardBalance)}</b></button>}
          <button className="reset-button" onClick={resetData}>Clear all budget data</button>
        </section>
      )}

      <button className="fab" onClick={() => openSheet("expense")} aria-label="Add an expense">+</button>
      <nav className="bottom-nav" aria-label="Main navigation">
        <button className={tab === "home" ? "active" : ""} onClick={() => setTab("home")}><span>⌂</span>Home</button>
        <button className={tab === "activity" ? "active" : ""} onClick={() => setTab("activity")}><span>≡</span>Activity</button>
        <button className={tab === "plan" ? "active" : ""} onClick={() => setTab("plan")}><span>◎</span>Plan</button>
      </nav>

      {sheet && (
        <div className="sheet-backdrop" onMouseDown={closeSheet}>
          {sheet === "expense" ? (
            <form className="sheet" onSubmit={addExpense} onMouseDown={(event) => event.stopPropagation()}>
              <SheetHeader eyebrow="NEW RECORD" title="Add expense" onClose={closeSheet} />
              <AmountField value={amount} onChange={setAmount} />
              <label className="field-label">What is it for?<input className="text-field" placeholder="e.g. Music subscription" value={note} onChange={(event) => setNote(event.target.value)} /></label>
              <label className="field-label">Spend date<input className="text-field date-field" type="date" value={expenseDate} onChange={(event) => setExpenseDate(event.target.value)} /></label>
              {expenseDate > localDateKey() && <p className="schedule-hint">This will be recorded as scheduled. Your money will only change when you open the app on or after {formatDate(expenseDate)}.</p>}
              <div className="field-label">Budget</div>
              <div className="segmented">{(["Needs", "Wants"] as Category[]).map((item) => <button type="button" className={category === item ? "selected" : ""} onClick={() => setCategory(item)} key={item}>{item}</button>)}</div>
              <div className="field-label">Paid with</div>
              <div className="segmented">{(["Main account", "Credit card"] as Payment[]).map((item) => <button type="button" className={payment === item ? "selected" : ""} onClick={() => setPayment(item)} key={item}>{item}</button>)}</div>
              <button className="save-button" type="submit">{expenseDate > localDateKey() ? "Schedule expense" : "Save expense"}</button>
            </form>
          ) : (
            <form className="sheet" onSubmit={sheet === "income" ? addMainBalance : addCardDue} onMouseDown={(event) => event.stopPropagation()}>
              <SheetHeader eyebrow={sheet === "income" ? "NEW MONEY" : "CREDIT CARD"} title={sheet === "income" ? "Add to main balance" : "Add card due"} onClose={closeSheet} />
              <p className="sheet-copy">{sheet === "income" ? `This amount will be split ${data.needsPercent}% needs, ${data.wantsPercent}% wants, and ${data.savingsPercent}% savings.` : "Add any new amount currently due on your credit card."}</p>
              <AmountField value={amount} onChange={setAmount} />
              <label className="field-label">Note (optional)<input className="text-field" placeholder={sheet === "income" ? "e.g. Salary" : "e.g. Statement adjustment"} value={note} onChange={(event) => setNote(event.target.value)} /></label>
              <button className="save-button" type="submit">{sheet === "income" ? "Add and allocate" : "Add card due"}</button>
            </form>
          )}
        </div>
      )}
      {notice && <div className="toast">{notice}</div>}
    </main>
  );
}

function SetupField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="setup-field">{label}<span><b>₱</b><input inputMode="decimal" placeholder="0.00" value={value} onChange={(event) => onChange(event.target.value)} /></span></label>;
}

function SplitEditor({ value, onChange }: { value: Split; onChange: (value: Split) => void }) {
  const total = splitTotal(value);
  function change(key: keyof Split, input: string) {
    onChange({ ...value, [key]: Math.max(0, Math.min(100, Number(input) || 0)) });
  }
  return (
    <div className="split-editor">
      <div className="split-heading"><b>Allocation percentages</b><span className={total === 100 ? "valid" : "invalid"}>{total}% total</span></div>
      {(["needs", "wants", "savings"] as (keyof Split)[]).map((key) => <label className="split-row" key={key}><span><i className={key} />{key[0].toUpperCase() + key.slice(1)}</span><span className="percent-field"><input type="number" min="0" max="100" inputMode="decimal" value={value[key]} onChange={(event) => change(key, event.target.value)} /><b>%</b></span></label>)}
      {total !== 100 && <small className="split-warning">Adjust the percentages until they total 100%.</small>}
    </div>
  );
}

function AllocationPreview({ amount, split }: { amount: number; split: Split }) {
  return <div className="allocation-preview"><div><span>Needs</span><b>{formatPeso(allocation(amount, split.needs))}</b></div><div><span>Wants</span><b>{formatPeso(allocation(amount, split.wants))}</b></div><div><span>Savings</span><b>{formatPeso(allocation(amount, split.savings))}</b></div></div>;
}

function BudgetBucket({ kind, icon, label, amount, progress, percent }: { kind: string; icon: string; label: string; amount: number; progress: number; percent: number }) {
  return <article className={`bucket-card ${kind}`}><div className="bucket-icon">{icon}</div><p>{label}</p><strong>{formatPeso(amount)}</strong><div className="progress"><span style={{ width: `${progress}%` }} /></div><small>{percent}% allocation · {Math.round(progress)}% left</small></article>;
}

function SheetHeader({ eyebrow, title, onClose }: { eyebrow: string; title: string; onClose: () => void }) {
  return <><div className="sheet-handle" /><div className="sheet-head"><div><p className="eyebrow">{eyebrow}</p><h2>{title}</h2></div><button type="button" onClick={onClose} aria-label="Close">×</button></div></>;
}

function AmountField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return <label className="field-label">Amount<span className="amount-field"><b>₱</b><input autoFocus inputMode="decimal" placeholder="0.00" value={value} onChange={(event) => onChange(event.target.value)} /></span></label>;
}

function activityPresentation(activity: Activity) {
  if (activity.kind === "income" || activity.kind === "setup") return { icon: "＋", tone: "income", sign: "+" };
  if (activity.kind === "card_due") return { icon: "▣", tone: "card", sign: "+" };
  if (activity.kind === "card_payment") return { icon: "✓", tone: "card", sign: "−" };
  if (activity.kind === "plan") return { icon: "%", tone: "plan", sign: "" };
  return { icon: activity.category === "Wants" ? "✦" : "⌂", tone: activity.category?.toLowerCase() || "needs", sign: "−" };
}

function ActivityList({ activities }: { activities: Activity[] }) {
  if (!activities.length) return <div className="empty-state"><span>◎</span><b>No activity yet</b><small>Every money change will appear here.</small></div>;
  return (
    <div className="transaction-list">
      {activities.map((activity) => {
        const view = activityPresentation(activity);
        const detail = activity.detail || [activity.category, activity.payment].filter(Boolean).join(" · ");
        return (
          <article className={`transaction ${activity.status}`} key={activity.id}>
            <div className={`transaction-icon ${view.tone}`}>{view.icon}</div>
            <div className="transaction-copy"><strong>{activity.title}</strong><span>{activity.status === "scheduled" ? `Scheduled · ${detail}` : detail}</span></div>
            <div className="transaction-amount">
              {activity.amount > 0 ? <strong className={view.sign === "+" ? "positive" : ""}>{view.sign}{formatPeso(activity.amount)}</strong> : <strong>Updated</strong>}
              <span>{activity.status === "scheduled" ? `Due ${formatDate(activity.scheduledFor || activity.activityDate)}` : formatDate(activity.activityDate)}</span>
            </div>
          </article>
        );
      })}
    </div>
  );
}
