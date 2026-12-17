import { Logo } from "../components/shell";
import { Link } from "../lib/router";

export function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center px-6 text-center">
      <div>
        <Logo />
        <h1 className="mt-8 text-4xl font-bold">Page not found</h1>
        <p className="mt-2 text-ink-soft">The page you are looking for does not exist or has moved.</p>
        <Link to="/" className="mt-6 inline-flex h-10 items-center rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800">Back to the home page</Link>
      </div>
    </div>
  );
}
