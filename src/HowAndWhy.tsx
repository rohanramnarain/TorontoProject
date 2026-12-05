import { ChartNoAxesColumn, ChevronDown, ClipboardCheck, Cpu, Database, Workflow } from 'lucide-react';

const steps = [
  { title: 'Qwen3', description: 'Runs on your GPU and turns your question and the dataset schema into a JSON query plan.', icon: Cpu },
  { title: 'Query validation', description: 'Checks the plan against the dataset and compiles SQL with bound values.', icon: ClipboardCheck },
  { title: 'DuckDB-Wasm', description: 'Runs that SQL against Toronto’s published CSV snapshot.', icon: Database },
  { title: 'Results', description: 'Shows the answer alongside the filters, executed SQL, and City data source.', icon: ChartNoAxesColumn },
];

export function HowAndWhy() {
  return (
    <details className="how-why">
      <summary>
        <Workflow size={18} aria-hidden="true" />
        <span>How and Why</span>
        <ChevronDown size={17} aria-hidden="true" className="summary-arrow" />
      </summary>
      <div className="how-why-content">
        <p>
          Public data should be easy to ask about and easy to verify. Your device runs the AI, so you can ask questions without datacenters processing them.
        </p>
        <figure className="architecture">
          <figcaption>From your question to an answer, on your device</figcaption>
          <ol className="architecture-steps" role="list">
            {steps.map(({ title, description, icon: Icon }) => (
              <li key={title}>
                <span className="architecture-icon"><Icon size={18} aria-hidden="true" /></span>
                <div><strong>{title}</strong><p>{description}</p></div>
              </li>
            ))}
          </ol>
        </figure>
        <p className="architecture-hosting">
          Firebase Hosting serves the app and Toronto snapshot. When you first enable AI, your browser downloads the model from Hugging Face and its WebGPU library from GitHub.
        </p>
      </div>
    </details>
  );
}
