import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { NORTH_24_PARGANAS_SUBDIVISIONS } from '../../data/defaults';
import type { PortalConfig, SchoolRegistration, StudentEntry } from '../../types/sports';

export function AdminAnalytics({
  portalConfig,
  registrations,
  students,
}: {
  portalConfig: PortalConfig;
  registrations: SchoolRegistration[];
  students: StudentEntry[];
}) {
  const groupData = useMemo(() => {
    return (['A', 'B', 'C'] as const).map((g) => {
      const grpStudents = students.filter((s) => s.groupCode === g);
      return {
        name: `Group ${g}`,
        Boys: grpStudents.filter((s) => s.gender === 'Boys').length,
        Girls: grpStudents.filter((s) => s.gender === 'Girls').length,
      };
    });
  }, [students]);

  const subDivisionData = useMemo(() => {
    const circleToSubDiv = new Map<string, string>();
    portalConfig.panchayats.forEach((p) => {
      circleToSubDiv.set(p.id, p.subDivision || 'Other');
    });

    const subDivs = Array.from(
      new Set<string>([
        ...NORTH_24_PARGANAS_SUBDIVISIONS,
        ...portalConfig.panchayats.map((p) => p.subDivision || '').filter(Boolean),
      ])
    );

    return subDivs.map((sd) => {
      const sdRegs = registrations.filter((r) => circleToSubDiv.get(r.panchayatId) === sd);
      const sdStudents = students.filter((s) => circleToSubDiv.get(s.panchayatId) === sd);
      return {
        name: sd.replace(' Sadar', ''),
        Submissions: sdRegs.length,
        Competitors: sdStudents.length,
      };
    });
  }, [portalConfig.panchayats, registrations, students]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="bg-white border border-line rounded-xl p-5 space-y-4">
        <div>
          <h3 className="font-display text-base font-bold text-ochre-deep">
            Participation by Age Group &amp; Gender
          </h3>
          <p className="text-xs text-ink-muted">Boys vs Girls across Group A, B &amp; C (District-wide)</p>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={groupData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E4D4BE" />
              <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#665041' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#665041' }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Boys" fill="#B84208" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Girls" fill="#F97316" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="bg-white border border-line rounded-xl p-5 space-y-4">
        <div>
          <h3 className="font-display text-base font-bold text-ochre-deep">
            Sub-Division Participation Breakdown (4 Sub-Divisions)
          </h3>
          <p className="text-xs text-ink-muted">
            Host Circle Submissions &amp; Competitors across {portalConfig.panchayats.length} Sub-Divisions
          </p>
        </div>
        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={subDivisionData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#F3D2B3" />
              <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#6E482B' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#6E482B' }} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Competitors" fill="#EA580C" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Submissions" fill="#F59E0B" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
