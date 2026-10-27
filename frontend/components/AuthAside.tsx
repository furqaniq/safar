export default function AuthAside({ title, text }: { title: string; text: string }) {
  return (
    <aside className="auth-aside">
      <p className="auth-urdu" lang="ur" aria-hidden="true">سفر</p>
      <h2>{title}</h2>
      <p>{text}</p>
    </aside>
  );
}
