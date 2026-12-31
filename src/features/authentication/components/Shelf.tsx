// The drawing on the sign-in page: box files, registers and someone at work on one long shelf. Decoration only, so it is
// hidden from screen readers. Everything stands on y = 0; x runs left to right, and the page is centred on x = 640.
// Colours come from the tokens through the .shelf classes in globals.css. Red is used once: the register being sat on.
import type { ReactNode } from "react";

type Fill = 0 | 1 | 2 | 3; // white, pale, navy, red
const DARK = (f: Fill) => (f >= 2 ? "l w" : "l");

const At = ({ x, y = 0, r = 0, k = 1, children }: { x: number; y?: number; r?: number; k?: number; children: ReactNode }) => (
  <g transform={`translate(${x} ${y}) rotate(${r}) scale(${k})`}>{children}</g>
);
const Shape = ({ d, f = 0 }: { d: string; f?: Fill }) => <path className={`o f${f}`} d={d} />;
const Line = ({ d }: { d: string }) => <path className="l" d={d} />;
// An arm or leg: a thick navy line, with a thinner white one inside it when it is not solid.
const Limb = ({ d, w, solid }: { d: string; w: number; solid?: boolean }) => (
  <>
    <path className="limb k" d={d} strokeWidth={w + 4.4} />
    {!solid && <path className="limb w" d={d} strokeWidth={w} />}
  </>
);

const BoxFile = ({ x, w, h, f = 0 }: { x: number; w: number; h: number; f?: Fill }) => (
  <At x={x}>
    <rect className={`o f${f}`} y={-h} width={w} height={h} rx={2} />
    <rect className="o f0" x={w * 0.22} y={14 - h} width={w * 0.56} height={h * 0.28} rx={1.5} />
    <Line d={`M${w * 0.34} ${14 - h * 0.9}H${w * 0.66}M${w * 0.34} ${14 - h * 0.83}H${w * 0.58}`} />
    <circle className="o f0" cx={w / 2} cy={-20} r={6} />
  </At>
);
const Register = ({ x, h, w = 20, f = 0, r }: { x: number; h: number; w?: number; f?: Fill; r?: number }) => (
  <At x={x} r={r}>
    <rect className={`o f${f}`} y={-h} width={w} height={h} rx={2} />
    <path className={DARK(f)} d={`M1 ${12 - h}H${w - 1}M1 ${18 - h}H${w - 1}M1 -14H${w - 1}`} />
  </At>
);
const LyingFlat = ({ x, y = 0, w, h, f = 0 }: { x: number; y?: number; w: number; h: number; f?: Fill }) => (
  <At x={x} y={y}>
    <rect className={`o f${f}`} y={-h} width={w} height={h} rx={3} />
    <Line d={`M12 ${-h}V0M18 ${-h}V0M${w - 14} ${-h}V0`} />
  </At>
);
const Plant = ({ x }: { x: number }) => (
  <At x={x} k={0.95}>
    <Shape d="M-17 -34H17L13 0H-13Z" />
    <Line d="M-15.5 -25H15.5M0 -34V-84M0 -50C-4 -60 -10 -64 -16 -66M0 -58C5 -68 10 -72 17 -74" />
    <Shape f={1} d="M0 -82C-11 -94 -9 -108 0 -118C9 -108 11 -94 0 -82Z" />
    <Shape d="M-14 -65C-28 -64 -35 -73 -37 -84C-25 -86 -14 -79 -14 -65Z" />
    <Shape f={2} d="M15 -73C16 -87 26 -93 38 -92C38 -80 30 -71 15 -73Z" />
  </At>
);
const Calculator = ({ x }: { x: number }) => (
  <At x={x}>
    <rect className="o f0" y={-62} width={44} height={62} rx={5} />
    <rect className="o f1" x={7} y={-54} width={30} height={13} rx={2} />
    {[11, 22, 33].map((cx) => [-32, -21, -10].map((cy) => <circle key={`${cx}${cy}`} className="f2" cx={cx} cy={cy} r={2.6} />))}
  </At>
);
const Person = ({ x, y }: { x: number; y: number }) => (
  <At x={x} y={y}>
    <Limb w={21} d="M4 -14C36 -16 52 -14 58 -6C62 14 60 34 66 62" />
    <At x={69} y={74} r={14}><Shape f={2} d="M-7 -7H6C9 -2 15 -1 20 2Q23 7 19 7H-7Z" /></At>
    <Limb w={21} d="M2 -12C28 -14 40 -12 46 -4C48 18 40 36 38 66" />
    <At x={40} y={78} r={4}><Shape f={2} d="M-7 -7H6C9 -2 15 -1 20 2Q23 7 19 7H-7Z" /></At>
    <Limb w={10} d="M1 -100V-80" />
    <Shape f={2} d="M-9 -86Q3 -80 13 -86Q22 -80 21 -58L20 -6Q0 2 -20 -4L-21 -58Q-21 -82 -9 -86Z" />
    <At x={3} y={-116} r={8}>
      <Shape d="M-14 2C-15 -13 -4 -18 5 -16C14 -14 16 -6 16 -2L20 4L16 6C16 13 11 17 4 17C-6 17 -13 12 -14 2Z" />
      <circle className="f2" cx={-18} cy={-14} r={8.5} />
      <Shape f={2} d="M-14 9C-21 -6 -14 -20 1 -20C11 -21 17 -15 16 -8C9 -9 4 -9 0 -7C-3 -1 -7 7 -14 9Z" />
      <path className="o" fill="none" d="M8 -1V1.5M7 8.5Q10 10 12.5 8" />
    </At>
    <Shape f={1} d="M70 -27L86 -63H89.5L74 -25Z" />
    <Shape f={1} d="M28 -28H74V-24H28Z" />
    <Limb w={12} solid d="M-2 -72C-8 -48 6 -36 40 -34" />
    <path className="l w" d="M2 -66C-2 -48 10 -40 32 -38" />
    <circle className="o f0" cx={46} cy={-34} r={6.5} />
  </At>
);

// Files either side of the main drawing, for wide screens.
const MoreFiles = () => (
  <>
    <BoxFile x={0} w={46} h={164} /><BoxFile x={46} w={46} h={164} f={1} />
    <Register x={92} h={128} /><Register x={112} h={128} f={2} /><Register x={132} w={24} h={138} />
    <Plant x={222} />
    <BoxFile x={300} w={42} h={150} /><BoxFile x={342} w={42} h={150} f={2} /><BoxFile x={384} w={42} h={150} />
    <Register x={426} w={18} h={120} f={1} /><Register x={444} w={18} h={120} />
    <LyingFlat x={520} w={150} h={26} /><LyingFlat x={528} y={-26} w={132} h={22} f={1} />
  </>
);

export default function Shelf() {
  return (
    <div className="shelf" aria-hidden="true">
      <svg viewBox="-1280 -240 3840 250" focusable="false">
        <path className="o" d="M-1280 0H2560" />
        {[-1480, -760, 1420, 2140].map((x) => <At key={x} x={x}><MoreFiles /></At>)}

        <BoxFile x={-38} w={42} h={150} /><BoxFile x={4} w={42} h={150} f={1} /><BoxFile x={46} w={42} h={150} />
        <Register x={88} h={128} f={2} /><Register x={108} h={128} />

        <LyingFlat x={200} w={170} h={30} /><LyingFlat x={208} y={-30} w={150} h={26} f={3} /><LyingFlat x={196} y={-56} w={166} h={32} />
        <Person x={270} y={-88} />
        <Plant x={436} />

        <LyingFlat x={566} w={150} h={26} /><LyingFlat x={574} y={-26} w={132} h={22} f={1} />
        <At x={636} y={-48}><Shape d="M-13 -27H13V-8Q13 0 5 0H-5Q-13 0 -13 -8Z" /><Line d="M13 -21H17Q23 -21 23 -15T17 -8H13" /></At>
        <Calculator x={752} />

        <BoxFile x={858} w={44} h={96} /><BoxFile x={902} w={44} h={132} f={1} /><BoxFile x={946} w={44} h={168} /><BoxFile x={990} w={44} h={206} f={2} />
        <Register x={1034} h={128} /><Register x={1054} h={128} f={1} /><Register x={1107} h={128} r={-14} />

        <BoxFile x={1184} w={46} h={164} /><BoxFile x={1230} w={46} h={164} f={1} /><BoxFile x={1276} w={46} h={164} />
        <Register x={1322} h={128} f={2} /><Register x={1342} h={128} />
      </svg>
    </div>
  );
}
