import Link from "next/link";
import TitrationWorkbench from "./TitrationWorkbench";
import PendulumWorkbench from "./PendulumWorkbench";
import OsmosisWorkbench from "./OsmosisWorkbench";
import {
  Atom,
  BookOpen,
  ChartNoAxesCombined,
  Code2,
  FlaskConical,
  Microscope,
  ArrowUpRight,
  ShieldCheck,
} from "lucide-react";

const subjects = [
  {
    name: "Chemistry",
    code: "9701",
    icon: FlaskConical,
    accent: "from-emerald-500/15 to-teal-500/5",
    border: "border-emerald-500/20",
    examples: ["Titration", "Qualitative analysis", "Electrolysis"],
    state: "Prototype available",
    detail: "Manipulate apparatus, control quantities, observe reactions and calculate results.",
  },
  {
    name: "Physics",
    code: "9702",
    icon: Atom,
    accent: "from-sky-500/15 to-blue-500/5",
    border: "border-sky-500/20",
    examples: ["Simple pendulum", "Electric circuits", "Waves and optics"],
    state: "Prototype available",
    detail: "Change variables, take measurements, investigate relationships and analyse data.",
  },
  {
    name: "Biology",
    code: "9700",
    icon: Microscope,
    accent: "from-lime-500/15 to-green-500/5",
    border: "border-lime-500/20",
    examples: ["Osmosis", "Enzyme investigations", "Microscopy"],
    state: "Prototype available",
    detail: "Explore biological investigations, observations, drawings, measurements and graphs.",
  },
  {
    name: "Mathematics",
    code: "9709",
    icon: ChartNoAxesCombined,
    accent: "from-violet-500/15 to-purple-500/5",
    border: "border-violet-500/20",
    examples: ["Graph investigations", "Statistics", "Mathematical modelling"],
    state: "In development",
    detail: "Explore mathematical relationships by changing values, constructing graphs and testing models.",
  },
  {
    name: "Computer Science",
    code: "9618",
    icon: Code2,
    accent: "from-amber-500/15 to-orange-500/5",
    border: "border-amber-500/20",
    examples: ["Logic gates", "Algorithms", "Data representation"],
    state: "Existing specialist lab",
    detail: "Practise computing concepts and use real execution environments where supported.",
  },
] as const;

function Status({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex rounded-full border border-[var(--card-border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--muted-foreground)]">
      {children}
    </span>
  );
}

export default function VirtualLabHome() {
  return (
    <main className="min-h-full bg-[var(--background)] pb-12 text-[var(--foreground)]">
      <section className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-9">
        <div className="overflow-hidden rounded-3xl border border-[var(--card-border)] bg-[var(--surface)]">
          <div className="relative isolate px-5 py-7 sm:px-8 sm:py-10">
            <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,var(--primary)/14%,transparent_55%)]" />
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--card-border)] bg-[var(--surface-2)] px-3 py-1.5 text-xs font-semibold text-[var(--muted-foreground)]">
                <FlaskConical size={14} /> Shadecode Student
              </span>
              <Status>Multi-subject workspace</Status>
            </div>
            <div className="mt-5 max-w-3xl">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--primary)]">Explore · Experiment · Understand</p>
              <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-5xl">Virtual Lab</h1>
              <p className="mt-4 max-w-2xl text-sm leading-7 text-[var(--muted-foreground)] sm:text-base">
                A practical learning environment for science, mathematics and computing.
                Investigate ideas, change variables, collect evidence and explain what your results mean.
              </p>
            </div>
            <div className="mt-7 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)]/80 p-4">
                <p className="text-sm font-semibold">Work with models</p>
                <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">Interact with apparatus, diagrams, datasets and computational environments.</p>
              </div>
              <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)]/80 p-4">
                <p className="text-sm font-semibold">Build evidence</p>
                <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">Record observations, measurements, calculations, graphs and conclusions.</p>
              </div>
              <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)]/80 p-4">
                <p className="text-sm font-semibold">Learn from results</p>
                <p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">Review your method, identify errors and improve your explanations.</p>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-9 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--muted-foreground)]">Choose a subject</p>
            <h2 className="mt-1 text-2xl font-bold">Your laboratory spaces</h2>
          </div>
          <p className="max-w-md text-xs leading-5 text-[var(--muted-foreground)]">Activities will be released as their simulations, curriculum mapping and assessments are reviewed.</p>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {subjects.map((subject) => {
            const Icon = subject.icon;
            return (
              <article key={subject.code} className={`overflow-hidden rounded-2xl border ${subject.border} bg-[var(--surface)]`}>
                <div className={`bg-gradient-to-br ${subject.accent} p-5`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex size-11 items-center justify-center rounded-xl border border-[var(--card-border)] bg-[var(--surface)]">
                      <Icon size={21} aria-hidden="true" />
                    </div>
                    <Status>{subject.state}</Status>
                  </div>
                  <h3 className="mt-5 text-xl font-bold">{subject.name}</h3>
                  <p className="mt-1 text-xs text-[var(--muted-foreground)]">Cambridge subject {subject.code}</p>
                  <p className="mt-3 min-h-12 text-sm leading-6 text-[var(--muted-foreground)]">{subject.detail}</p>
                </div>
                <div className="p-5">
                  <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-[var(--muted-foreground)]">Planned practical areas</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {subject.examples.map((example) => (
                      <span key={example} className="rounded-lg border border-[var(--card-border)] bg-[var(--surface-2)] px-2.5 py-1.5 text-xs text-[var(--foreground)]">{example}</span>
                    ))}
                  </div>
                  {subject.code === "9701" ? (
                    <Link href="#titration-lab" className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--primary-foreground)] hover:opacity-90">
                      Open titration practical <ArrowUpRight size={16} />
                    </Link>
                  ) : subject.code === "9702" ? (
                    <Link href="#pendulum-lab" className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--primary-foreground)] hover:opacity-90">
                      Open pendulum investigation <ArrowUpRight size={16} />
                    </Link>
                  ) : subject.code === "9700" ? (
                    <Link href="#osmosis-lab" className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--primary-foreground)] hover:opacity-90">
                      Open osmosis practical <ArrowUpRight size={16} />
                    </Link>
                  ) : subject.code === "9618" ? (
                    <Link href="/comp-lab" className="mt-5 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-sm font-semibold text-[var(--primary-foreground)] hover:opacity-90">
                      Open Comp Lab <ArrowUpRight size={16} />
                    </Link>
                  ) : (
                    <div className="mt-5 flex min-h-11 items-center gap-2 rounded-xl border border-dashed border-[var(--card-border)] px-3 text-xs text-[var(--muted-foreground)]">
                      <BookOpen size={15} /> Practical activities are being prepared
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        <section id="titration-lab" className="mt-8 space-y-3 scroll-mt-24">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--muted-foreground)]">First activity prototype</p>
            <h2 className="mt-1 text-2xl font-bold">Chemistry · Titration</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--muted-foreground)]">Explore the interactive model and save your investigation on this device. Signed-in learners can request an evidence-based Cortex review when online. Simulated readings are not proof of physical practical competence.</p>
          </div>
          <TitrationWorkbench />
        </section>

        <section id="pendulum-lab" className="mt-8 space-y-3 scroll-mt-24">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--muted-foreground)]">Physics investigation prototype</p>
            <h2 className="mt-1 text-2xl font-bold">Physics · Simple pendulum</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--muted-foreground)]">Change the pendulum length, time complete oscillations and calculate an experimental estimate of gravitational field strength.</p>
          </div>
          <PendulumWorkbench />
        </section>

        <section id="osmosis-lab" className="mt-8 space-y-3 scroll-mt-24">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--muted-foreground)]">Biology investigation prototype</p>
            <h2 className="mt-1 text-2xl font-bold">Biology · Osmosis in potato cylinders</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--muted-foreground)]">Enter measured masses from a practical, compare concentrations and estimate the isotonic point.</p>
          </div>
          <OsmosisWorkbench />
        </section>

        <section className="mt-8 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
          <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-5 sm:p-6">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--muted-foreground)]">How an activity works</p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {[
                ["01", "Prepare", "Understand the objective, apparatus, variables and safety requirements."],
                ["02", "Investigate", "Follow a guided method or plan your own investigation."],
                ["03", "Record", "Capture observations, measurements and other experimental evidence."],
                ["04", "Analyse", "Calculate, graph, interpret and explain your findings."],
              ].map(([number, title, description]) => (
                <div key={number} className="flex gap-3 rounded-xl bg-[var(--surface-2)] p-3">
                  <span className="pt-0.5 text-xs font-bold text-[var(--primary)]">{number}</span>
                  <div><p className="text-sm font-semibold">{title}</p><p className="mt-1 text-xs leading-5 text-[var(--muted-foreground)]">{description}</p></div>
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-2xl border border-[var(--card-border)] bg-[var(--surface)] p-5 sm:p-6">
            <div className="flex items-center gap-2"><ShieldCheck size={18} className="text-[var(--primary)]" /><h2 className="text-sm font-bold">Understand the evidence</h2></div>
            <p className="mt-3 text-sm leading-6 text-[var(--muted-foreground)]">
              Virtual experiments help you practise procedures and understand scientific relationships. A simulation is not the same as handling real laboratory equipment, and simulated results do not certify physical practical competence.
            </p>
            <p className="mt-3 text-xs leading-5 text-[var(--muted-foreground)]">
              Every activity will identify its simulation limits, curriculum source and assessment method.
            </p>
          </div>
        </section>
      </section>
    </main>
  );
}
