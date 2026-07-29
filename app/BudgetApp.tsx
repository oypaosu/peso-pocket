"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

type Category = "Needs" | "Wants";
type Payment = "Main account" | "Credit card";
type Tab = "home" | "activity" | "plan";
type Sheet = "expense" | "income" | "card" | null;

type Split = {
  needs: number;
  wants: number;
  savings: number;
};

type Transaction = {
  id: string;
  note: string;
  amount: number;
  category: Category;
  payment: Payment;
  date: string;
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
  transactions: Transaction[];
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
  transactions: [],
};

const peso = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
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

function normalizeState(value: Partial<BudgetState>): BudgetState {
  const mainBalance = Number(value.mainBalance) || 0;
  const needsPercent = Number.isFinite(value.needsPercent) ? Number(value.needsPercent) : DEFAULT_SPLIT.needs;
  const wantsPercent = Number.isFinite(value.wantsPercent) ? Number(value.wantsPercent) : DEFAULT_SPLIT.wants;
  const savingsPercent = Number.isFinite(value.savingsPercent) ? Number(value.savingsPercent) : DEFAULT_SPLIT.savings;
  const migratedSavingsPlan = allocation(mainBalance, savingsPercent);

  return {
    ...STARTER_STATE,
    ...value,
    mainBalance,
    needsPercent,
    wantsPercent,
    savingsPercent,
    savingsPlan: Number.isFinite(value.savingsPlan) ? Number(value.savingsPlan) : Math.max(migratedSavingsPlan, 1),
    savingsRemaining: Number.isFinite(value.savingsRemaining) ? Number(value.savingsRemaining) : migratedSavingsPlan,
    transactions: Array.isArray(value.transactions) ? value.transactions : [],
  };
}

export default function BudgetApp() {
  const [data, setData] = useState<BudgetState>(STARTER_STATE);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>("home");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [notice, setNotice] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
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
        setPlanSplit({
          needs: normalized.needsPercent,
          wants: normalized.wantsPercent,
          savings: normalized.savingsPercent,
        });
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
    const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
    if ("serviceWorker" in navigator) navigator.serviceWorker.register(`${basePath}/sw.js`).catch(() => undefined);
  }, []);

  const spendable = data.mainBalance - data.cardBalance - data.savingsRemaining;
  const total = data.mainBalance + data.savingsBalance - data.cardBalance;
  const needsProgress = Math.max(0, Math.min(100, (data.needsRemaining / data.needsPlan) * 100));
  const wantsProgress = Math.max(0, Math.min(100, (data.wantsRemaining / data.wantsPlan) * 100));
  const savingsProgress = Math.max(0, Math.min(100, (data.savingsRemaining / data.savingsPlan) * 100));
  const groupedTransactions = useMemo(
    () => data.transactions.slice(0, tab === "home" ? 4 : undefined),
    [data.transactions, tab],
  );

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
    setPlanSplit({
      needs: previous.needsPercent,
      wants: previous.wantsPercent,
      savings: previous.savingsPercent,
    });
    setUndoStack((history) => history.slice(1));
    showNotice("Last money change undone");
  }

  function addExpense(event: FormEvent) {
    event.preventDefault();
    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0 || !note.trim()) return;
    const transaction: Transaction = {
      id: crypto.randomUUID(),
      note: note.trim(),
      amount: numericAmount,
      category,
      payment,
      date: "Today",
    };
    commitData((current) => ({
      ...current,
      mainBalance: payment === "Main account" ? current.mainBalance - numericAmount : current.mainBalance,
      cardBalance: payment === "Credit card" ? current.cardBalance + numericAmount : current.cardBalance,
      needsRemaining: category === "Needs" ? current.needsRemaining - numericAmount : current.needsRemaining,
      wantsRemaining: category === "Wants" ? current.wantsRemaining - numericAmount : current.wantsRemaining,
      transactions: [transaction, ...current.transactions],
    }));
    closeSheet();
    showNotice("Expense saved");
  }

  function addMainBalance(event: FormEvent) {
    event.preventDefault();
    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0) return;
    commitData((current) => {
      const needsAdded = allocation(numericAmount, current.needsPercent);
      const wantsAdded = allocation(numericAmount, current.wantsPercent);
      const savingsAdded = allocation(numericAmount, current.savingsPercent);
      return {
        ...current,
        mainBalance: current.mainBalance + numericAmount,
        needsPlan: current.needsPlan + needsAdded,
        needsRemaining: current.needsRemaining + needsAdded,
        wantsPlan: current.wantsPlan + wantsAdded,
        wantsRemaining: current.wantsRemaining + wantsAdded,
        savingsPlan: current.savingsPlan + savingsAdded,
        savingsRemaining: current.savingsRemaining + savingsAdded,
      };
    });
    closeSheet();
    showNotice("Money added and allocated");
  }

  function addCardDue(event: FormEvent) {
    event.preventDefault();
    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0) return;
    commitData((current) => ({ ...current, cardBalance: current.cardBalance + numericAmount }));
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
    };
    setData(nextData);
    setPlanSplit(setupSplit);
  }

  function openSheet(nextSheet: Exclude<Sheet, null>) {
    setAmount("");
    setNote("");
    setSheet(nextSheet);
  }

  function closeSheet() {
    setAmount("");
    setNote("");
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
        <div>
          <p className="eyebrow">MY MONEY</p>
          <h1>Peso Pocket</h1>
        </div>
        <div className="top-actions">
          <button className="undo-button" onClick={undoLastChange} disabled={!undoStack.length} aria-label="Undo last money change">↶ Undo</button>
          <button className="avatar" aria-label="Personal budget profile">M</button>
        </div>
      </header>

      {tab === "home" && (
        <>
          <section className="balance-card">
            <div className="balance-top">
              <div>
                <p className="muted-label">Safe to spend</p>
                <strong>{formatPeso(spendable)}</strong>
              </div>
              <span className="balance-mark">₱</span>
            </div>
            <div className="account-row">
              <div>
                <span>Main account</span>
                <b>{formatPeso(data.mainBalance)}</b>
              </div>
              <div>
                <span>Card due</span>
                <b>{formatPeso(data.cardBalance)}</b>
              </div>
            </div>
            <p className="balance-note">Safe to spend already sets aside your credit card due and planned savings.</p>
          </section>

          <section className="quick-actions">
            <button onClick={() => openSheet("income")}><span>＋</span><div><b>Add money</b><small>Auto-allocate it</small></div></button>
            <button onClick={() => openSheet("card")}><span>▣</span><div><b>Add card due</b><small>Update anytime</small></div></button>
          </section>

          <section className="section-head">
            <div>
              <p className="eyebrow">THIS CYCLE</p>
              <h2>Your budget</h2>
            </div>
            <button className="text-button" onClick={() => setTab("plan")}>Edit split</button>
          </section>

          <section className="bucket-grid">
            <BudgetBucket kind="needs" icon="⌂" label="Needs left" amount={data.needsRemaining} progress={needsProgress} percent={data.needsPercent} />
            <BudgetBucket kind="wants" icon="✦" label="Wants left" amount={data.wantsRemaining} progress={wantsProgress} percent={data.wantsPercent} />
            <BudgetBucket kind="savings" icon="↗" label="Savings to set aside" amount={data.savingsRemaining} progress={savingsProgress} percent={data.savingsPercent} />
          </section>

          <section className="savings-strip">
            <div className="savings-icon">✓</div>
            <div>
              <p>Protected savings</p>
              <strong>{formatPeso(data.savingsBalance)}</strong>
            </div>
            <span>Already separate</span>
          </section>

          <section className="section-head activity-title">
            <div>
              <p className="eyebrow">LATEST</p>
              <h2>Activity</h2>
            </div>
            <button className="text-button" onClick={() => setTab("activity")}>See all</button>
          </section>
          <TransactionList transactions={groupedTransactions} />
        </>
      )}

      {tab === "activity" && (
        <section className="page-section">
          <p className="eyebrow">YOUR RECORDS</p>
          <h2>Activity</h2>
          <p className="page-intro">Every expense lowers its budget when you record it, even if you paid by card.</p>
          <TransactionList transactions={groupedTransactions} />
        </section>
      )}

      {tab === "plan" && (
        <section className="page-section">
          <p className="eyebrow">MAKE IT YOURS</p>
          <h2>Budget plan</h2>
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

          {data.cardBalance > 0 && (
            <button className="pay-card" onClick={payCard}>
              <span>Pay credit card</span>
              <b>{formatPeso(data.cardBalance)}</b>
            </button>
          )}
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
              <label className="field-label">
                What was it for?
                <input className="text-field" placeholder="e.g. Groceries" value={note} onChange={(event) => setNote(event.target.value)} />
              </label>
              <div className="field-label">Budget</div>
              <div className="segmented">
                {(["Needs", "Wants"] as Category[]).map((item) => <button type="button" className={category === item ? "selected" : ""} onClick={() => setCategory(item)} key={item}>{item}</button>)}
              </div>
              <div className="field-label">Paid with</div>
              <div className="segmented">
                {(["Main account", "Credit card"] as Payment[]).map((item) => <button type="button" className={payment === item ? "selected" : ""} onClick={() => setPayment(item)} key={item}>{item}</button>)}
              </div>
              <button className="save-button" type="submit">Save expense</button>
            </form>
          ) : (
            <form className="sheet" onSubmit={sheet === "income" ? addMainBalance : addCardDue} onMouseDown={(event) => event.stopPropagation()}>
              <SheetHeader
                eyebrow={sheet === "income" ? "NEW MONEY" : "CREDIT CARD"}
                title={sheet === "income" ? "Add to main balance" : "Add card due"}
                onClose={closeSheet}
              />
              <p className="sheet-copy">
                {sheet === "income"
                  ? `This amount will be split ${data.needsPercent}% needs, ${data.wantsPercent}% wants, and ${data.savingsPercent}% savings.`
                  : "Add any new amount currently due on your credit card."}
              </p>
              <AmountField value={amount} onChange={setAmount} />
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
  return (
    <label className="setup-field">
      {label}
      <span><b>₱</b><input inputMode="decimal" placeholder="0.00" value={value} onChange={(event) => onChange(event.target.value)} /></span>
    </label>
  );
}

function SplitEditor({ value, onChange }: { value: Split; onChange: (value: Split) => void }) {
  const total = splitTotal(value);
  function change(key: keyof Split, input: string) {
    const nextValue = Math.max(0, Math.min(100, Number(input) || 0));
    onChange({ ...value, [key]: nextValue });
  }
  return (
    <div className="split-editor">
      <div className="split-heading"><b>Allocation percentages</b><span className={total === 100 ? "valid" : "invalid"}>{total}% total</span></div>
      {(["needs", "wants", "savings"] as (keyof Split)[]).map((key) => (
        <label className="split-row" key={key}>
          <span><i className={key} />{key[0].toUpperCase() + key.slice(1)}</span>
          <span className="percent-field"><input type="number" min="0" max="100" inputMode="decimal" value={value[key]} onChange={(event) => change(key, event.target.value)} /><b>%</b></span>
        </label>
      ))}
      {total !== 100 && <small className="split-warning">Adjust the percentages until they total 100%.</small>}
    </div>
  );
}

function AllocationPreview({ amount, split }: { amount: number; split: Split }) {
  return (
    <div className="allocation-preview">
      <div><span>Needs</span><b>{formatPeso(allocation(amount, split.needs))}</b></div>
      <div><span>Wants</span><b>{formatPeso(allocation(amount, split.wants))}</b></div>
      <div><span>Savings</span><b>{formatPeso(allocation(amount, split.savings))}</b></div>
    </div>
  );
}

function BudgetBucket({ kind, icon, label, amount, progress, percent }: { kind: string; icon: string; label: string; amount: number; progress: number; percent: number }) {
  return (
    <article className={`bucket-card ${kind}`}>
      <div className="bucket-icon">{icon}</div>
      <p>{label}</p>
      <strong>{formatPeso(amount)}</strong>
      <div className="progress"><span style={{ width: `${progress}%` }} /></div>
      <small>{percent}% allocation · {Math.round(progress)}% left</small>
    </article>
  );
}

function SheetHeader({ eyebrow, title, onClose }: { eyebrow: string; title: string; onClose: () => void }) {
  return (
    <>
      <div className="sheet-handle" />
      <div className="sheet-head">
        <div><p className="eyebrow">{eyebrow}</p><h2>{title}</h2></div>
        <button type="button" onClick={onClose} aria-label="Close">×</button>
      </div>
    </>
  );
}

function AmountField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="field-label">
      Amount
      <span className="amount-field"><b>₱</b><input autoFocus inputMode="decimal" placeholder="0.00" value={value} onChange={(event) => onChange(event.target.value)} /></span>
    </label>
  );
}

function TransactionList({ transactions }: { transactions: Transaction[] }) {
  if (!transactions.length) return <div className="empty-state"><span>◎</span><b>No expenses yet</b><small>Your new records will appear here.</small></div>;
  return (
    <div className="transaction-list">
      {transactions.map((transaction) => (
        <article className="transaction" key={transaction.id}>
          <div className={`transaction-icon ${transaction.category.toLowerCase()}`}>{transaction.category === "Needs" ? "⌂" : "✦"}</div>
          <div className="transaction-copy">
            <strong>{transaction.note}</strong>
            <span>{transaction.category} · {transaction.payment}</span>
          </div>
          <div className="transaction-amount">
            <strong>−{formatPeso(transaction.amount)}</strong>
            <span>{transaction.date}</span>
          </div>
        </article>
      ))}
    </div>
  );
}
