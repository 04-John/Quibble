import { Skel } from "./Skel";

/** The hero card as a skeleton (screens 20, 22): label, figure, a line, three actions, the cost bar, chips. */
export function SkelHero() {
  return (
    <section className="hero stack g5" aria-hidden="true">
      <div className="row between g4 flex-wrap">
        <div className="stack g3">
          <Skel w={130} />
          <Skel w={210} h={38} shape="block" />
          <Skel w={260} />
        </div>
        <div className="row g3">
          <Skel w={120} h={44} shape="block" />
          <Skel w={120} h={44} shape="block" />
          <Skel w={120} h={44} shape="block" />
        </div>
      </div>
      <Skel w="100%" h={26} />
      <div className="row g4">
        <Skel w={90} />
        <Skel w={120} />
        <Skel w={110} />
      </div>
    </section>
  );
}
