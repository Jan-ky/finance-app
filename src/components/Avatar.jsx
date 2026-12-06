import { initials } from '../lib/format.js';

// The person's photo when there is one, their initials otherwise.
export default function Avatar({ url, name, className = '' }) {
  return url
    ? <img className={`av ${className}`} src={url} alt="" />
    : <span className={`av ${className}`} aria-hidden="true">{initials(name || '')}</span>;
}
