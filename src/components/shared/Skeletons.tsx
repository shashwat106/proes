import type { Outline } from "@/components/layout/page-outline";

// The outline of a page, shown from the click until the page itself is ready (PageArea).
// Built from the same classes as the real pages, so nothing jumps when the page arrives. Still grey shapes: no
// shimmer or pulse (Motion Rules 1). It holds no data and looks the same for everyone, so it may show before the
// person's access is checked; the page behind it still checks. Screen readers hear the loading bar's "Loading" instead.

const WIDTHS = [62, 48, 71, 55, 66, 43, 58, 69];
const times = (n: number) => Array.from({ length: n }, (_, i) => i);

function Bar({ w, h = 12 }: { w: number | string; h?: number }) {
  return <span className="sk" style={{ width: w, height: h }} />;
}

function Page({ narrow, children }: { narrow?: boolean; children: React.ReactNode }) {
  return (
    <div className={`skp ${narrow ? "narrow" : ""}`} aria-hidden="true">{children}</div>
  );
}

// The top line: actions on the left, search on the right.
function Head({ actions = 0, search = true }: { actions?: number; search?: boolean }) {
  return (
    <div className="head mb">
      <div className="bar tl">{times(actions).map((i) => <Bar key={i} w={i ? 92 : 136} h={42} />)}</div>
      {search && <div className="bar tr"><span className="sk search-ph" style={{ height: 42 }} /></div>}
    </div>
  );
}

function Tabs({ n }: { n: number }) {
  return <div className="wbar"><div className="wtabs">{times(n).map((i) => <span key={i} className="skt"><Bar w={i ? 74 : 92} h={14} /></span>)}</div></div>;
}

function Rows({ n }: { n: number }) {
  return (
    <div className="card skrows">
      {times(n).map((i) => (
        <div key={i} className="skrow"><Bar w={48} /><span className="skm"><Bar w={`${WIDTHS[i % WIDTHS.length]}%`} h={14} /></span><Bar w={84} /><Bar w={64} /></div>
      ))}
    </div>
  );
}

function Bands({ n }: { n: number }) {
  return (
    <div className="pcards">
      {times(n).map((i) => (
        <div key={i} className="proj">
          <div className="row pband skband"><Bar w={58} h={24} /><Bar w={`${WIDTHS[i % WIDTHS.length] / 2}%`} h={14} /></div>
        </div>
      ))}
    </div>
  );
}

// Groups, Projects, Feedback, Waiting to close.
function ListSkeleton({ actions, search, tabs = 0, rows = 10 }: { actions?: number; search?: boolean; tabs?: number; rows?: number }) {
  return <Page>{(actions || search !== false) && <Head actions={actions} search={search} />}{tabs > 0 && <Tabs n={tabs} />}<Rows n={rows} /></Page>;
}

// People & teams: its filters sit under the tabs.
function PeopleSkeleton() {
  return <Page><Tabs n={2} /><div className="skfil"><Head actions={1} /></div><Rows n={10} /></Page>;
}

// Teams / Subprojects and the Activity log: projects as bands. The admin and partners have a line of buttons above.
function BandsSkeleton({ head, actions, tabs = 0 }: { head: boolean; actions?: number; tabs?: number }) {
  return <Page>{head && <Head actions={actions} />}{tabs > 0 && <Tabs n={tabs} />}<Bands n={6} /></Page>;
}

// My work: the three columns.
function BoardSkeleton() {
  return (
    <Page>
      <Tabs n={2} />
      <div className="board">
        {[3, 2, 2].map((cards, c) => (
          <div key={c} className={`bcol ${c ? "" : "lead"}`}>
            <div className="skh"><Bar w={96} h={16} /></div>
            {times(cards).map((i) => (
              <div key={i} className="bcard skcard"><Bar w={`${WIDTHS[c + i]}%`} h={14} /><Bar w="80%" /><Bar w={72} /></div>
            ))}
          </div>
        ))}
      </div>
    </Page>
  );
}

// Overview: the headline, the five counts and the list under them.
function OverviewSkeleton() {
  return (
    <Page>
      <div className="head mb"><div className="skcard"><Bar w={320} h={28} /><Bar w={180} /></div></div>
      <div className="cnt">{times(5).map((i) => <a key={i} className="skcard"><Bar w={40} h={28} /><Bar w={104} /></a>)}</div>
      <Rows n={8} />
    </Page>
  );
}

// One project or one group: its title, a line of facts, and its list. A project's buttons take a line of their own for
// the admin and partners, who have more of them.
function DetailSkeleton({ status, wide }: { status?: boolean; wide?: boolean }) {
  return (
    <Page>
      <span className="back"><Bar w={72} /></span>
      <div className="head"><div className="skcard"><Bar w={150} /><Bar w={300} h={28} />{status && <Bar w={92} h={26} />}</div>{!wide && <div className="bar"><Bar w={120} h={42} /></div>}</div>
      {wide && <div className="skwide"><Bar w={620} h={42} /></div>}
      <div className="pmeta"><Bar w={96} /><Bar w={130} /><Bar w={110} /></div>
      <Rows n={7} />
    </Page>
  );
}

// Create project and Import.
function FormSkeleton({ tabs = 0 }: { tabs?: number }) {
  return (
    <Page narrow>
      <span className="back"><Bar w={72} /></span>
      <div className="head mb"><Bar w={190} h={28} /></div>
      {tabs > 0 && <Tabs n={tabs} />}
      <div className="card skform">{times(4).map((i) => <div key={i} className="skcard"><Bar w={90} /><Bar w="100%" h={42} /></div>)}</div>
    </Page>
  );
}

// firm: the admin and partners, whose pages carry more buttons.
export default function PageSkeleton({ outline, firm }: { outline: Outline; firm: boolean }) {
  switch (outline) {
    case "board": return <BoardSkeleton />;
    case "overview": return <OverviewSkeleton />;
    case "teams": return <BandsSkeleton head={firm} actions={1} tabs={2} />;
    case "log": return <BandsSkeleton head={firm} />;
    case "projects": return <ListSkeleton actions={2} tabs={4} />;
    case "groups": return <ListSkeleton tabs={1} />;
    case "people": return <PeopleSkeleton />;
    case "feedback": return <ListSkeleton search={false} tabs={3} rows={6} />;
    case "close": return <ListSkeleton search={false} rows={5} />;
    case "project": return <DetailSkeleton status wide={firm} />;
    case "group": return <DetailSkeleton />;
    case "form": return <FormSkeleton />;
    case "import": return <FormSkeleton tabs={3} />;
  }
}
