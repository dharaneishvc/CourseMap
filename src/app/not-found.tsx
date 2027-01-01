import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-10 text-center">
      <h1 className="mb-2 text-2xl font-semibold">Not found</h1>
      <p className="mb-6 text-muted">There is no such page, or it is not published yet. Check the code: it starts with the year, like 23CS202.</p>
      <div className="flex justify-center gap-2">
        <Link href="/" className="btn btn-primary">All programs</Link>
        <Link href="/search" className="btn">Search</Link>
      </div>
    </div>
  );
}
