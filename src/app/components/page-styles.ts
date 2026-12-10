// Styles shared by the Plan and Done journal pages.
export const PAGE_STYLES = `
  :host { display: block; }
  .visually-hidden {
    position: absolute !important; width: 1px; height: 1px; padding: 0; margin: -1px;
    overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; border: 0;
  }
  .page { padding: 22px 24px 26px; height: 100%; box-sizing: border-box; }
  .page-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
  .page-head h2 {
    margin: 0; font-family: Georgia, 'Times New Roman', serif; font-size: 1.6rem; font-weight: 700;
    color: var(--accent);
  }
  .quick { display: flex; gap: 6px; }
  .quick button {
    border: 1px solid #e2e8f0; background: white; color: #475569; border-radius: 999px;
    padding: 4px 12px; font-size: 0.8rem; font-weight: 600; cursor: pointer;
  }
  .quick button[aria-pressed="true"] { background: var(--accent-soft); border-color: var(--accent); color: var(--accent-ink); }

  .day-heading {
    margin: 18px 0 10px; padding-bottom: 8px; border-bottom: 2px solid var(--accent-soft);
    font-size: 1rem; color: #1e293b;
  }
  .muted { color: #64748b; font-size: 0.9rem; }

  .group { border: 0; margin: 0 0 16px; padding: 0; min-width: 0; }
  .group-title, .group legend {
    display: block; padding: 0; margin-bottom: 6px;
    font-size: 0.75rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #64748b;
  }
  .list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 2px; }
  .row { display: flex; align-items: center; gap: 10px; min-height: 36px; padding: 2px 4px; border-radius: 6px; }
  .row:hover { background: #f8fafc; }
  .row .text { flex: 1; overflow-wrap: anywhere; }
  .row.done .text { text-decoration: line-through; color: #94a3b8; }
  .row label { display: flex; align-items: center; gap: 10px; flex: 1; cursor: pointer; }
  .row input[type="checkbox"] { width: 18px; height: 18px; accent-color: var(--accent); cursor: pointer; flex-shrink: 0; }
  .row input[type="checkbox"]:disabled { cursor: not-allowed; }
  .bullet { width: 18px; text-align: center; color: var(--accent); flex-shrink: 0; }
  .remove {
    border: 0; background: transparent; color: #94a3b8; width: 28px; height: 28px; border-radius: 6px;
    cursor: pointer; flex-shrink: 0;
  }
  .remove:hover, .remove:focus-visible { background: #fee2e2; color: #b91c1c; }
  .empty { color: #94a3b8; font-style: italic; padding: 6px 4px; }

  .add-row { display: flex; gap: 8px; margin-top: 8px; }
  .add-row input {
    flex: 1; min-width: 0; padding: 8px 10px; border: 1px solid #cbd5e1; border-radius: 8px; font: inherit;
    background: white;
  }
  .add-row button {
    border: 0; background: var(--accent); color: white; font-weight: 600; border-radius: 8px;
    padding: 0 14px; cursor: pointer;
  }
  .add-row button:disabled { opacity: 0.45; cursor: not-allowed; }

  .field-label { display: block; margin: 18px 0 6px; font-size: 0.75rem; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; color: #64748b; }
  textarea {
    width: 100%; box-sizing: border-box; resize: vertical; min-height: 140px; padding: 4px 10px;
    border: 1px solid #e2e8f0; border-radius: 8px; font: inherit; line-height: 28px; color: #1e293b;
    background: white repeating-linear-gradient(to bottom, transparent 0 27px, #e2e8f0 27px 28px);
    background-attachment: local; background-origin: content-box;
  }
  @media (max-width: 480px) {
    .page { padding: 18px 14px 20px; }
  }
  textarea:focus, .add-row input:focus { outline: 2px solid var(--accent); outline-offset: 1px; border-color: transparent; }
`;
