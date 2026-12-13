import Link from "next/link";

type Props = {
  title?: string;
  body?: string;
  nextPath?: string;
};

export function SignInPrompt({
  title = "Sign in to see your people",
  body = "Create an account to save people and gift ideas. You only see the profiles on your account. Search stays open without signing in.",
  nextPath = "/people",
}: Props) {
  const next = encodeURIComponent(nextPath);
  return (
    <div className="search-shell rounded-[1.4rem] p-6 sm:p-7">
      <h2 className="font-[family-name:var(--font-fraunces)] text-2xl text-foam">
        {title}
      </h2>
      <p className="mt-3 max-w-xl text-sm leading-relaxed text-text-muted">
        {body}
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href={`/login?next=${next}`}
          className="cta-btn inline-flex h-11 items-center rounded-xl px-5"
        >
          Sign in
        </Link>
        <Link
          href={`/register?next=${next}`}
          className="ghost-btn inline-flex h-11 items-center px-5"
        >
          Create account
        </Link>
      </div>
    </div>
  );
}
