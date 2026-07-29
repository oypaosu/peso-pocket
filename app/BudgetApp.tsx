"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";

type Category = "Needs" | "Wants";
type Payment = "Main account" | "Credit card";
type Tab = "home" | "activity" | "plan";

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
  needsPlan: number;
  wantsPlan: number;
  transactions: Transaction[];
};

const STARTER_STATE: BudgetState = {
  configured: false,
  mainBalance: 0,
  savingsBalance: 0,
  cardBalance: 0,
  needsRemaining: 0,
  wantsRemaining: 0,
  needsPlan: 1,
  wantsPlan: 1,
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

export default function BudgetApp() {
  const [data, setData] = useState<BudgetState>(STARTER_STATE);
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>("home");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [category, setCategory] = useState<Category>("Needs");
  const [payment, setPayment] = useState<Payment>("Main account");
  const [setup, setSetup] = useState({ main: "", savings: "", card: "", needs: "", wants: "" });

  useEffect(() => {
    const saved = window.localStorage.getItem("peso-pocket-v1");
    if (saved) {
      try {
        setData(JSON.parse(saved));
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

  const spendable = data.mainBalance - data.cardBalance;
  const total = data.mainBalance + data.savingsBalance - data.cardBalance;
  const needsPercent = Math.max(0, Math.min(100, (data.needsRemaining / data.needsPlan) * 100));
  const wantsPercent = Math.max(0, Math.min(100, (data.wantsRemaining / data.wantsPlan) * 100));

  const groupedTransactions = useMemo(() => data.transactions.slice(0, tab === "home" ? 4 : undefined), [data.transactions, tab]);

  function showNotice(message: string) {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 2600);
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
    setData((current) => ({
      ...current,
      mainBalance: payment === "Main account" ? current.mainBalance - numericAmount : current.mainBalance,
      cardBalance: payment === "Credit card" ? current.cardBalance + numericAmount : current.cardBalance,
      needsRemaining: category === "Needs" ? current.needsRemaining - numericAmount : current.needsRemaining,
      wantsRemaining: category === "Wants" ? current.wantsRemaining - numericAmount : current.wantsRemaining,
      transactions: [transaction, ...current.transactions],
    }));
    setAmount("");
    setNote("");
    setSheetOpen(false);
    showNotice("Expense saved");
  }

  function payCard() {
    if (data.cardBalance <= 0) return;
    const paymentAmount = data.cardBalance;
    setData((current) => ({ ...current, mainBalance: current.mainBalance - paymentAmount, cardBalance: 0 }));
    showNotice(`${formatPeso(paymentAmount)} card payment recorded`);
  }

  function updatePlan(key: "needsRemaining" | "wantsRemaining", value: string) {
    const amountValue = Number(value);
    if (Number.isNaN(amountValue)) return;
    setData((current) => ({ ...current, [key]: amountValue }));
  }

  function resetData() {
    if (!window.confirm("Clear all budget data from this device?")) return;
    setData(STARTER_STATE);
    showNotice("Budget data cleared");
  }

  function completeSetup(event: FormEvent) {
    event.preventDefault();
    const main = Number(setup.main) || 0;
    const savings = Number(setup.savings) || 0;
    const card = Number(setup.card) || 0;
    const needs = Number(setup.needs) || 0;
    const wants = Number(setup.wants) || 0;
    setData({
      ...STARTER_STATE,
      configured: true,
      mainBalance: main,
      savingsBalance: savings,
      cardBalance: card,
      needsRemaining: needs,
      wantsRemaining: wants,
      needsPlan: Math.max(needs, 1),
      wantsPlan: Math.max(wants, 1),
    });
  }

  if (!loaded) return <main className="app-shell loading-screen"><span>₱</span></main>;

  if (!data.configured) {
    return (
      <main className="app-shell setup-screen">
        <div className="setup-mark">₱</div>
        <p className="eyebrow">PRIVATE BY DESIGN</p>
        <h1>Welcome to<br />Peso Pocket</h1>
        <p className="setup-intro">Add your current snapshot once. These numbers stay in this browser on this device.</p>
        <form className="setup-form" onSubmit={completeSetup}>
          <SetupField label="Main bank balance" value={setup.main} onChange={(value) => setSetup({ ...setup, main: value })} />
          <SetupField label="Protected savings" value={setup.savings} onChange={(value) => setSetup({ ...setup, savings: value })} />
          <SetupField label="Credit card due" value={setup.card} onChange={(value) => setSetup({ ...setup, card: value })} />
          <div className="setup-pair">
            <SetupField label="Needs left" value={setup.needs} onChange={(value) => setSetup({ ...setup, needs: value })} />
            <SetupField label="Wants left" value={setup.wants} onChange={(value) => setSetup({ ...setup, wants: value })} />
          </div>
          <button className="save-button" type="submit">Start tracking</button>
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
        <button className="avatar" aria-label="Personal budget profile">M</button>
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
            <p className="balance-note">Safe to spend already sets aside your unpaid card charges.</p>
          </section>

          <section className="section-head">
            <div>
              <p className="eyebrow">THIS CYCLE</p>
              <h2>Your budget</h2>
            </div>
            <button className="text-button" onClick={() => setTab("plan")}>Edit plan</button>
          </section>

          <section className="bucket-grid">
            <article className="bucket-card needs">
              <div className="bucket-icon">⌂</div>
              <p>Needs left</p>
              <strong>{formatPeso(data.needsRemaining)}</strong>
              <div className="progress"><span style={{ width: `${needsPercent}%` }} /></div>
              <small>{Math.round(needsPercent)}% of plan left</small>
            </article>
            <article className="bucket-card wants">
              <div className="bucket-icon">✦</div>
              <p>Wants left</p>
              <strong>{formatPeso(data.wantsRemaining)}</strong>
              <div className="progress"><span style={{ width: `${wantsPercent}%` }} /></div>
              <small>{Math.round(wantsPercent)}% of plan left</small>
            </article>
          </section>

          <section className="savings-strip">
            <div className="savings-icon">↗</div>
            <div>
              <p>Protected savings</p>
              <strong>{formatPeso(data.savingsBalance)}</strong>
            </div>
            <span>Kept separate</span>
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
          <p className="page-intro">Adjust what remains whenever your plan changes. Your records stay intact.</p>

          <div className="plan-card">
            <label>
              Needs remaining
              <span className="money-input"><b>₱</b><input inputMode="decimal" value={data.needsRemaining} onChange={(e) => updatePlan("needsRemaining", e.target.value)} /></span>
            </label>
            <label>
              Wants remaining
              <span className="money-input"><b>₱</b><input inputMode="decimal" value={data.wantsRemaining} onChange={(e) => updatePlan("wantsRemaining", e.target.value)} /></span>
            </label>
          </div>

          <div className="snapshot-card">
            <p>Money snapshot</p>
            <div><span>Main bank balance</span><b>{formatPeso(data.mainBalance)}</b></div>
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

      <button className="fab" onClick={() => setSheetOpen(true)} aria-label="Add an expense">+</button>

      <nav className="bottom-nav" aria-label="Main navigation">
        <button className={tab === "home" ? "active" : ""} onClick={() => setTab("home")}><span>⌂</span>Home</button>
        <button className={tab === "activity" ? "active" : ""} onClick={() => setTab("activity")}><span>≡</span>Activity</button>
        <button className={tab === "plan" ? "active" : ""} onClick={() => setTab("plan")}><span>◎</span>Plan</button>
      </nav>

      {sheetOpen && (
        <div className="sheet-backdrop" onMouseDown={() => setSheetOpen(false)}>
          <form className="sheet" onSubmit={addExpense} onMouseDown={(event) => event.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="sheet-head">
              <div><p className="eyebrow">NEW RECORD</p><h2>Add expense</h2></div>
              <button type="button" onClick={() => setSheetOpen(false)} aria-label="Close">×</button>
            </div>
            <label className="field-label">
              Amount
              <span className="amount-field"><b>₱</b><input autoFocus inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} /></span>
            </label>
            <label className="field-label">
              What was it for?
              <input className="text-field" placeholder="e.g. Groceries" value={note} onChange={(e) => setNote(e.target.value)} />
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

function TransactionList({ transactions }: { transactions: Transaction[] }) {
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
