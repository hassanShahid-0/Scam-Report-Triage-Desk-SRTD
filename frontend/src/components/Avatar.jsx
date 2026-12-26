/** A person as initials. The colour only comes from the name, so it is the same everywhere. */
export default function Avatar({ name = '', size }) {
  const words = name.trim().split(/\s+/);
  const initials = `${words[0]?.[0] ?? ''}${words.length > 1 ? words.at(-1)[0] : ''}`.toUpperCase();
  const tone = [...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 4;
  return <span className={`avatar tone-${tone}`} style={size && { '--size': size }} aria-hidden="true">{initials}</span>;
}
