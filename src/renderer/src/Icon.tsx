// One icon from the pet's hand-drawn set (see src/shared/icons.ts).
import { iconSvg } from "../../shared/icons";

export function Icon({ name, size = 20, className = "" }: { name: string; size?: number; className?: string }) {
  return <span className={`icon ${className}`} style={{ width: size, height: size }} aria-hidden dangerouslySetInnerHTML={{ __html: iconSvg(name, size) }} />;
}
