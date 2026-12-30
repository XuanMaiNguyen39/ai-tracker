"use client";
/** Opens the chosen month on the same page. Without scripts, the button does the same. */
export function IssueMenu({ chosen, options }: { chosen: string; options: { value: string; name: string }[] }) {
  return (
    <form className="iss" method="get">
      <label className="m" htmlFor="issue">Issue</label>
      <select id="issue" name="issue" key={chosen} defaultValue={chosen} onChange={(event) => {
        const address = new URL(window.location.href);
        if (event.target.value) address.searchParams.set("issue", event.target.value);
        else address.searchParams.delete("issue");
        address.searchParams.delete("item"); // the open item may not be in the other month
        window.location.assign(address);
      }}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.name}</option>)}
      </select>
      <noscript><button className="link">Go</button></noscript>
    </form>
  );
}
