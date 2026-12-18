import { BookOpen, CheckCircle2, FileCheck2, ShieldAlert } from 'lucide-react';
import { formatDob } from '../data/defaults';
import { useFirebase } from '../context/FirebaseContext';
import type { AppRoute } from '../types/sports';

export function GuidePage({ onNavigate }: { onNavigate: (route: AppRoute) => void }) {
  const { portalConfig } = useFirebase();

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6 py-10 space-y-10">
      <div className="space-y-2 pb-6 border-b border-line">
        <p className="text-xs font-bold uppercase tracking-[0.12em] text-saffron">
          Official District Sports Handbook · North 24 Parganas DPSC
        </p>
        <h1 className="font-display text-3xl sm:text-4xl font-extrabold text-ochre-deep tracking-tight">
          42nd Annual Sports 2026 — Rules, Eligibility &amp; Guide
        </h1>
        <p className="text-sm text-ink-muted">
          পশ্চিমবঙ্গ প্রাথমিক বিদ্যালয় ক্রীড়া প্রতিযোগিতা — উত্তর ২৪ পরগনা জেলা ৪২তম বার্ষিক ক্রীড়া নিয়মাবলী ও নির্দেশিকা (২০২৬)
        </p>
      </div>

      {/* 01. Age Group Cutoffs */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-extrabold text-ochre-deep tracking-tight">
          01. Age Group Eligibility Cutoffs (2026)
        </h2>
        <p className="text-sm text-ink-muted">
          Date of birth must match both the school Admission Register and the Banglar Shiksha student profile.
        </p>

        <div className="saffron-card rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-surface border-b border-line text-xs font-semibold text-ochre-deep">
                  <th className="py-3 px-4">Group</th>
                  <th className="py-3 px-4">Bengali Division</th>
                  <th className="py-3 px-4">DOB From</th>
                  <th className="py-3 px-4">DOB Up To</th>
                  <th className="py-3 px-4">Max Individual Events</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-sm">
                {portalConfig.groups.map((grp) => (
                  <tr key={grp.code}>
                    <td className="py-3 px-4 font-bold text-ochre-deep">{grp.name}</td>
                    <td className="py-3 px-4 text-ink">{grp.nameBn}</td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums">{formatDob(grp.dobMin)}</td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums">{formatDob(grp.dobMax)}</td>
                    <td className="py-3 px-4 font-mono text-xs font-semibold text-saffron tabular-nums">
                      {grp.code === 'A'
                        ? 'Max 2 Track/Field OR Yoga'
                        : 'Max 2 Track/Field OR Yoga OR Gymnastics'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 02. Sub-Division Co-Ordinator Data Entry Protocol */}
      <section className="bg-saffron-soft border border-saffron/30 rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2.5 text-ochre-deep">
          <ShieldAlert className="size-5 text-saffron shrink-0" />
          <h2 className="font-display text-xl font-bold">
            02. Five Sub-Divisions &amp; Co-Ordinator Data Entry Protocol (1st &amp; 2nd Qualifiers)
          </h2>
        </div>
        <p className="text-sm text-ink leading-relaxed">
          Data entry in the District Portal is carried out exclusively by the <strong>5 District Admin–authorized Sub-Division Co-Ordinators</strong> under <strong>{portalConfig.circleName}</strong>. Sub-Division Co-Ordinator names are assigned by District Admin and remain strictly read-only on the public form. Each Sub-Division submits a maximum of <strong>2 participants per Event (1st &amp; 2nd Position from Sub-Division Sports)</strong>:
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-1 text-xs sm:text-sm text-ochre-deep font-medium">
          {portalConfig.panchayats.map((p, i) => (
            <div key={p.id} className="bg-white border border-line rounded-lg px-3 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="block truncate font-semibold">{i + 1}. {p.name} Sub-Division</span>
                <span className="block text-[11px] text-ink-muted truncate">
                  {p.nameBn || 'North 24 Parganas'} · {p.convenorName ? `Co-Ord: ${p.convenorName}` : 'Co-Ordinator Pending Admin Assignment'}
                </span>
              </div>
              <span className="text-[11px] font-mono text-ink-muted shrink-0">{p.code}</span>
            </div>
          ))}
        </div>
        <p className="text-xs text-ink-muted pt-1">
          Every submitted Sub-Division batch receives a unique Reference Number (<span className="font-mono">N24P-...</span>) and is routed to the District Sports Committee Admin Console for verification, Chest Number allotment, and 8.56 × 5.4 cm Athlete Identity Card generation.
        </p>
      </section>

      {/* 03. Event Limits & Participation Rules */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-ochre-deep">
          03. Event Limits &amp; Participation Rules
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[
            {
              title: 'Strict Event Combination Rules (Boys & Girls)',
              text: 'Group A: 75m Race, Long Jump, Shuttle Race (Crouch / Normal Start) — Max 2 events OR Yoga only. Group B & C: 100m Race, 200m Race, High Jump, Long Jump — Max 2 events OR Yoga only OR Gymnastics only.',
            },
            {
              title: 'Age Group & Gymnastics Cross-Group Rule',
              text: 'For Athletics and Yoga, students must strictly compete in the age group matching their Date of Birth. For Gymnastics only (Group B & C), a participant smaller (younger) in age may participate above their age group, but an older participant cannot participate in a smaller age group.',
            },
            {
              title: 'State Sports Participation Cap',
              text: `A student who has already participated ${portalConfig.maxStateParticipations} or more times in the State Primary Sports Meet is flagged for eligibility scrutiny.`,
            },
            {
              title: 'Compulsory 14-Digit Banglar Shiksha Student Code (BSP ID)',
              text: 'Every participant must have a valid, unique 14-digit numeric Banglar Shiksha Student Code (BSP ID). Entries without a valid 14-digit number or marked NA are not accepted. Duplicate IDs across entries are automatically highlighted.',
            },
            {
              title: 'Championship Points System',
              text: '5 points for 1st Place (Gold), 3 points for 2nd Place (Silver), and 2 points for 3rd Place (Bronze) — tallied Sub-Division-wise, Circle-wise, and School-wise.',
            },
            {
              title: 'WBBPE Yoga Marking Rubric (Max 50 Marks)',
              text: '5 Asanas total — Grp 1 (2 Asanas), Grp 2 (1 Asana), Grp 3 (1 Asana), and Choice (1 Asana). Each Asana carries 10 marks: Ap (Approach) [2], Po (Posture) [4], Re (Retention) [2], and Rt (Return) [2]. Retention: Ka (A) 20s/15s/10s/10s; Kha (B) & Ga (C) Lottery 30s/20s/10s/10s.',
            },
            {
              title: 'WBBPE Gymnastics Marking Rubric (Max 20 Marks)',
              text: 'D-Score (Max 10.00): Element Value up to 7.80 (A=0.20..E=1.00) + EGR I–IV (0.50 each) + Bonus (0.10/0.20). E-Score (Max 10.00): Base (2.00–10.00 by element count) minus deductions (Small -0.10, Medium -0.30, Large -0.50, Fall -1.00, FIG COP).',
            },
            {
              title: 'Official 32-Slot State Sports Forwarding',
              text: '1st place winners across all 32 official District slots (Group A: 8 slots, Group B: 12 slots, Group C: 12 slots) represent North 24 Parganas DPSC at the WBBPE State Level Annual Primary School Sports Meet.',
            },
          ].map((rule) => (
            <div key={rule.title} className="bg-white border border-line rounded-xl p-5 space-y-1.5">
              <div className="flex items-center gap-2 text-ochre-deep">
                <CheckCircle2 className="size-4 text-saffron shrink-0" />
                <h3 className="font-display font-bold text-base">{rule.title}</h3>
              </div>
              <p className="text-sm text-ink-muted leading-relaxed">{rule.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 04. Mandatory Sports Day Documents */}
      <section className="bg-white border border-line rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2.5 text-ochre-deep">
          <FileCheck2 className="size-5 text-saffron shrink-0" />
          <h2 className="font-display text-xl font-bold">
            04. Mandatory Documents on Sports Day
          </h2>
        </div>
        <ul className="space-y-2 text-sm text-ink-muted list-disc pl-5">
          <li>Printed Sub-Division Admit Slip downloaded from the Track Status page, signed and sealed by the Sub-Division Co-Ordinator / SI of Schools and attested by the Head Teacher / TIC.</li>
          <li>Original and photocopy of Government Birth Certificate for every participating competitor.</li>
          <li>School Admission Register extract &amp; Banglarshiksha Student Profile printout showing PEN / BSP ID and Date of Birth.</li>
          <li>Two recent passport-size photographs of each competitor (attested by Head Teacher / TIC).</li>
        </ul>
        <div className="pt-3 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate('register')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-saffron text-white text-sm font-semibold hover:bg-saffron-hover transition-colors cursor-pointer"
          >
            <BookOpen className="size-4" />
            Go to Circle Participant Entry
          </button>
          <button
            type="button"
            onClick={() => onNavigate('track')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-line bg-surface text-ochre-deep text-sm font-semibold hover:bg-surface-strong transition-colors cursor-pointer"
          >
            Track Circle Admit Slip
          </button>
        </div>
      </section>
    </div>
  );
}
