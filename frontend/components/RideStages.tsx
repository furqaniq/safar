import type { RideStatus } from '@/lib/api';

const STAGES: { status: RideStatus; label: string }[] = [
  { status: 'REQUESTED', label: 'Finding a driver' },
  { status: 'ACCEPTED', label: 'On the way' },
  { status: 'DRIVER_ARRIVED', label: 'Arrived' },
  { status: 'IN_PROGRESS', label: 'On trip' },
];

/** The ride as a short road with four stops; done stops are green, the current one marigold. */
export default function RideStages({ status }: { status: RideStatus }) {
  const current = status === 'COMPLETED' ? STAGES.length : STAGES.findIndex((s) => s.status === status);
  return (
    <ol className="stages" aria-label="Ride progress">
      {STAGES.map((s, i) => (
        <li key={s.status} className={i < current ? 'done' : i === current ? 'now' : ''} aria-current={i === current ? 'step' : undefined}>
          <span className="stop" />
          <span className="stage-label">{s.label}</span>
        </li>
      ))}
    </ol>
  );
}
