// The stars that circle while a page opens: six bands, each turning at its own speed. Drawn only while an opening plays.
export const Swirl = () => (
  <div className="swl" aria-hidden="true"><div className="tlt">{[0, 1, 2, 3, 4, 5].map((n) => <img key={n} className={`sg s${n}`} src={`/swirl/${n}.svg`} alt="" />)}</div></div>
);
