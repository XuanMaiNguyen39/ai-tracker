import Link from "next/link";
export default function NotFound() {
  return <main className="sheet"><h1>Nothing is here</h1><p>This page or month does not exist.</p><Link className="btn" href="/">Go to the first page</Link></main>;
}
