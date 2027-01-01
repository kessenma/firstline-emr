export default function NotFound() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-20 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">Not found</h1>
      <p className="mt-3 text-muted-foreground">
        There&rsquo;s no article at this address.{' '}
        <a href="/" className="text-foreground underline underline-offset-4">
          All research
        </a>
      </p>
    </div>
  );
}
