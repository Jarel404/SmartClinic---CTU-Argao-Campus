import { runAction } from "./ActionStatus";
import { useState } from "react";
import { Empty, FormEnd, Icon, SearchBox } from "./StaffShared";
import { confirmAction } from "./ConfirmDialog";
import { sendJson } from "./clinicApi";

/* Medicine inventory screens.
   Admin: stock list, add, edit, restock, history.
   Doctor: MedicinePicker inside the consultation form.
   Nurse: DispenseView lists today's prescriptions and gives them out. */

const css = `
.inv-table { width:100%; border-collapse:collapse; font-size:.84rem; }
.inv-table th { text-align:left; padding:8px 10px; color:var(--muted); font-size:.72rem; font-weight:600; text-transform:uppercase; letter-spacing:.04em; border-bottom:1px solid var(--line); }
.inv-table td { padding:10px; border-bottom:1px solid var(--line); color:var(--navy); vertical-align:middle; }
.inv-table td strong { display:block; }
.inv-table td small { color:var(--muted); }
.inv-table .num { text-align:right; font-variant-numeric:tabular-nums; }
.inv-flags { display:flex; flex-wrap:wrap; gap:5px; }
.inv-flag { padding:2px 9px; border-radius:20px; font-size:.68rem; font-weight:700; background:#fff4d6; color:#7a5200; }
.inv-flag.bad { background:#fdecec; color:#9b1c1c; }
.inv-flag.ok { background:#e4f7ec; color:#14663a; }
.inv-delete { color:#b3261e !important; }
.inv-actions { display:flex; gap:10px; justify-content:flex-end; white-space:nowrap; }
.inv-wrap { overflow-x:auto; }
.inv-moves { list-style:none; margin:10px 0 0; padding:0; display:grid; gap:6px; font-size:.8rem; color:var(--navy); }
.inv-moves li { display:flex; justify-content:space-between; gap:10px; padding:7px 0; border-bottom:1px solid var(--line); }
.inv-moves small { color:var(--muted); display:block; }
.inv-moves b.in { color:var(--green); } .inv-moves b.out { color:#9b1c1c; }
.inv-rx { list-style:none; margin:12px 0 0; padding:0; display:grid; gap:10px; }
.inv-rx li { display:grid; grid-template-columns:1fr auto; gap:6px 12px; align-items:center; padding:12px 14px; border:1px solid var(--line); border-radius:14px; background:#fff; }
.inv-rx li.done { opacity:.7; background:var(--soft); }
.inv-rx strong { color:var(--navy); font-size:.88rem; }
.inv-rx small { color:var(--muted); display:block; font-size:.78rem; }
.inv-rx .why { grid-column:1 / -1; color:#9b1c1c; font-size:.78rem; font-weight:600; }
.inv-pick { display:grid; gap:8px; }
.inv-pick-row { display:grid; grid-template-columns:minmax(0,1fr) 90px auto; gap:8px; align-items:end; padding-bottom:10px; border-bottom:1px dashed var(--line); }
.inv-pick-row > label:nth-child(3) { grid-column:1 / -1; order:5; }
.inv-pick-row > button { order:3; }
.inv-pick-row > p { order:6; }
.inv-pick-row label { display:grid; gap:4px; font-size:.78rem; color:var(--navy); font-weight:600; }
.inv-pick-row button { padding:9px 11px; }
.inv-hint { color:var(--muted); font-size:.76rem; margin:0; }
`;

function stockFlags(m) {
  const flags = [];
  if (!m.active) flags.push(["Removed from list", "bad"]);
  if (m.out) flags.push(["Out of stock", "bad"]);
  else if (m.low) flags.push(["Low stock", ""]);
  if (m.expired) flags.push(["Expired", "bad"]);
  else if (m.expiringSoon) flags.push(["Expires soon", ""]);
  if (flags.length === 0) flags.push(["In stock", "ok"]);
  return flags;
}

export function MedicinesPanel({ medicines, movements, error, onAdd, onEdit, onRestock, onDelete }) {
  const [query, setQuery] = useState("");
  const [only, setOnly] = useState(false);
  const shown = medicines.filter((m) =>
    m.name.toLowerCase().includes(query.trim().toLowerCase()) && (!only || m.low || m.expired || m.expiringSoon));
  const attention = medicines.filter((m) => m.active && (m.low || m.expired || m.expiringSoon)).length;

  return (
    <section className="ad-view ad-card ad-panel" key="medicines">
      <style>{css}</style>
      <div className="ad-heading">
        <div><p className="ad-kicker">Inventory</p><h1>Medicines</h1></div>
        <button type="button" className="ad-btn" onClick={onAdd}>+ Add medicine</button>
      </div>
      {error && <p className="ad-error" role="alert">{error}</p>}
      <SearchBox label="Search medicines" query={query} onQuery={setQuery} />
      <p className="ad-muted ad-tip">
        {attention ? `${attention} ${attention === 1 ? "medicine needs" : "medicines need"} attention.` : "Nothing needs attention."}{" "}
        <button type="button" className="ad-link" onClick={() => setOnly(!only)}>{only ? "Show all" : "Show only warnings"}</button>
      </p>
      {shown.length === 0 ? (
        medicines.length === 0
          ? <Empty icon="pill" action="+ Add medicine" onAction={onAdd}>No medicines yet. Add what the clinic keeps in stock.</Empty>
          : <Empty>No medicines match.</Empty>
      ) : (
        <div className="inv-wrap">
          <table className="inv-table">
            <thead><tr><th>Medicine</th><th className="num">In stock</th><th>Expiry</th><th>Status</th><th /></tr></thead>
            <tbody>
              {shown.map((m) => (
                <tr key={m.id}>
                  <td><strong>{m.name}</strong><small>Reorder at {m.reorderLevel} {m.unit}s</small></td>
                  <td className="num"><strong>{m.stock}</strong><small>{m.unit}s</small></td>
                  <td>{m.expiryDate || "Not set"}</td>
                  <td><span className="inv-flags">{stockFlags(m).map(([text, tone]) => <span key={text} className={`inv-flag ${tone}`}>{text}</span>)}</span></td>
                  <td><span className="inv-actions">
                    {m.active && <button type="button" className="ad-link" onClick={() => onRestock(m)}>Restock</button>}
                    <button type="button" className="ad-link" onClick={() => onEdit(m)}>Edit</button>
                    {onDelete && <button type="button" className="ad-link inv-delete" onClick={() => onDelete(m)}>Delete</button>}
                  </span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h3 style={{ marginTop: 22 }}>Recent stock changes</h3>
      {movements.length === 0 ? <p className="ad-muted">No stock changes yet.</p> : (
        <ul className="inv-moves">
          {movements.slice(0, 10).map((m) => (
            <li key={m.id}>
              <span>{m.medicine}<small>{m.reason}{m.by ? ` · ${m.by}` : ""} · {m.when}</small></span>
              <b className={m.change > 0 ? "in" : "out"}>{m.change > 0 ? `+${m.change}` : m.change}</b>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// Add / edit / restock pop-up for the admin.
export function MedicineModal({ mode, medicine, token, formError, setFormError, onSaved, onCancel }) {
  const [busy, setBusy] = useState(false);
  const editing = mode === "medicine" && medicine;

  const submit = async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const yes = await confirmAction(
      mode === "restock"
        ? { title: "Add this stock?", message: `${medicine.name} stock will go up by the quantity you entered.`, confirmLabel: "Yes, add to stock" }
        : editing
          ? { title: "Save changes?", message: `${medicine.name} will be updated.`, confirmLabel: "Yes, save" }
          : { title: "Add this medicine?", message: "It will be added to the stock list that doctors prescribe from.", confirmLabel: "Yes, add medicine" });
    if (!yes) return;
    setBusy(true);
    try {
      if (mode === "restock") {
        const quantity = Number(form.get("quantity"));
        if (!Number.isInteger(quantity) || quantity < 1) throw new Error("Enter how many were added (1 or more).");
        await runAction({ pending: "Restocking...", success: "Stock added" }, () => sendJson(token, `medicines/${medicine.id}/restock`, "POST", {
          quantity, expiryDate: form.get("expiryDate"), note: form.get("note").trim(),
        }));
        onSaved(`${quantity} ${medicine.name} added to stock.`);
      } else if (editing) {
        await runAction({ pending: "Saving changes...", success: "Medicine updated" }, () => sendJson(token, `medicines/${medicine.id}`, "PATCH", {
          name: form.get("name").trim(), unit: form.get("unit").trim(), reorderLevel: Number(form.get("reorderLevel") || 0),
          expiryDate: form.get("expiryDate"), active: form.get("active") === "on",
        }));
        onSaved(`${form.get("name").trim()} was updated.`);
      } else {
        const name = form.get("name").trim();
        if (!name) throw new Error("Enter the medicine name.");
        await runAction({ pending: "Adding the medicine...", success: "Medicine added" }, () => sendJson(token, "medicines", "POST", {
          name, unit: form.get("unit").trim() || "tablet", quantity: Number(form.get("quantity") || 0),
          reorderLevel: Number(form.get("reorderLevel") || 0), expiryDate: form.get("expiryDate"),
        }));
        onSaved(`${name} was added to the medicine list.`);
      }
    } catch (error) {
      setFormError(error.message);
    } finally {
      setBusy(false);
    }
  };

  if (mode === "restock") {
    return (
      <>
        <p className="ad-kicker">Stock in</p><h2>Restock {medicine.name}</h2>
        <p className="ad-muted">Now {medicine.stock} {medicine.unit}s in stock.</p>
        <form className="ad-form" onSubmit={submit} noValidate>
          <label>Quantity received<input name="quantity" type="number" min="1" inputMode="numeric" autoFocus /></label>
          <label>New expiry date (optional)<input name="expiryDate" type="date" /></label>
          <label className="wide">Note (optional)<input name="note" maxLength={60} placeholder="Supplier or delivery note" /></label>
          <FormEnd error={formError} onCancel={onCancel} saveLabel={busy ? "Saving..." : "Add to stock"} />
        </form>
      </>
    );
  }
  return (
    <>
      <p className="ad-kicker">Inventory</p><h2>{editing ? "Edit medicine" : "Add medicine"}</h2>
      <form className="ad-form" onSubmit={submit} noValidate>
        <label className="wide">Name and strength<input name="name" defaultValue={medicine?.name} placeholder="Paracetamol 500 mg" autoFocus /></label>
        <label>Unit<input name="unit" defaultValue={medicine?.unit || "tablet"} placeholder="tablet" /></label>
        {!editing && <label>Opening stock<input name="quantity" type="number" min="0" defaultValue="0" inputMode="numeric" /></label>}
        <label>Reorder when stock is at<input name="reorderLevel" type="number" min="0" defaultValue={medicine?.reorderLevel ?? 20} inputMode="numeric" /></label>
        <label>Expiry date<input name="expiryDate" type="date" defaultValue={medicine?.expiryDate || ""} /></label>
        {editing && <label className="wide"><span><input name="active" type="checkbox" defaultChecked={medicine.active} /> Doctors can prescribe this medicine</span></label>}
        <FormEnd error={formError} onCancel={onCancel} saveLabel={busy ? "Saving..." : "Save"} />
      </form>
    </>
  );
}

// Doctor: choose medicines from the stock list (plus a free-text box for anything else).
export function MedicinePicker({ medicines, rows, onRows }) {
  const usable = medicines.filter((m) => m.active && !m.expired);
  const change = (index, patch) => onRows(rows.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  return (
    <div className="inv-pick wide">
      <style>{css}</style>
      {rows.map((row, index) => {
        const chosen = usable.find((m) => String(m.id) === String(row.medicineId));
        return (
          <div className="inv-pick-row" key={index}>
            <label>Medicine
              <select value={row.medicineId} onChange={(e) => change(index, { medicineId: e.target.value })}>
                <option value="">Choose from stock list</option>
                {usable.map((m) => <option key={m.id} value={m.id} disabled={m.out}>{m.name} ({m.out ? "out of stock" : `${m.stock} left`})</option>)}
              </select>
            </label>
            <label>Quantity
              <input type="number" min="1" inputMode="numeric" value={row.quantity} onChange={(e) => change(index, { quantity: e.target.value })} />
            </label>
            <label>Directions
              <input value={row.directions} maxLength={120} placeholder="1 tablet every 6 hours" onChange={(e) => change(index, { directions: e.target.value })} />
            </label>
            <button type="button" aria-label="Remove medicine" onClick={() => onRows(rows.filter((_, i) => i !== index))}>×</button>
            {chosen && Number(row.quantity) > chosen.stock && <p className="inv-hint" style={{ gridColumn: "1 / -1", color: "#9b1c1c" }}>Only {chosen.stock} {chosen.unit}s in stock. The nurse cannot give more until it is restocked.</p>}
          </div>
        );
      })}
      <button type="button" className="ad-link" style={{ justifySelf: "start" }}
        onClick={() => onRows([...rows, { medicineId: "", quantity: "", directions: "" }])}>+ Add a medicine from the stock list</button>
      {usable.length === 0 && <p className="inv-hint">No medicines are in the stock list yet. Ask the admin to add them, or type them below.</p>}
    </div>
  );
}

// Nurse: today's prescriptions, give them out and lower the stock.
export function DispenseView({ prescriptions, error, onGive, busyId }) {
  const waiting = prescriptions.filter((p) => !p.dispensed);
  const given = prescriptions.filter((p) => p.dispensed);
  return (
    <section className="ad-view ad-card ad-panel" key="dispense">
      <style>{css}</style>
      <div className="ad-heading"><div><p className="ad-kicker">Pharmacy</p><h1>Dispense medicines</h1></div></div>
      {error && <p className="ad-error" role="alert">{error}</p>}
      {prescriptions.length === 0 ? (
        <Empty icon="pill">No prescriptions today. They appear here after the doctor saves a consultation.</Empty>
      ) : (
        <>
          <h3>To give ({waiting.length})</h3>
          {waiting.length === 0 ? <p className="ad-muted">Everything has been given.</p> : (
            <ul className="inv-rx">
              {waiting.map((p) => (
                <li key={p.id}>
                  <div><strong>{p.patient}</strong><small>{p.instructions}{p.quantity ? ` · ${p.quantity} ${p.unit}${p.quantity === 1 ? "" : "s"}` : ""}</small></div>
                  <button type="button" className="ad-btn" disabled={Boolean(p.problem) || busyId === p.id} onClick={() => onGive(p)}>
                    {busyId === p.id ? "Saving..." : "Give"}
                  </button>
                  {p.problem && <span className="why"><Icon name="alert" /> {p.problem}</span>}
                </li>
              ))}
            </ul>
          )}
          {given.length > 0 && (
            <>
              <h3 style={{ marginTop: 20 }}>Given today ({given.length})</h3>
              <ul className="inv-rx">
                {given.map((p) => (
                  <li key={p.id} className="done"><div><strong>{p.patient}</strong><small>{p.instructions}</small></div><span className="inv-flag ok">Given</span></li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
