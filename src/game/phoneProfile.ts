export function phoneProfileActive(input: {
  coarsePointer: boolean;
  qa: boolean;
  search: string;
  height?: number;
}): boolean {
  if (input.qa) return false;
  const profile = new URLSearchParams(input.search.startsWith("?") ? input.search.slice(1) : input.search).get("profil");
  if (profile === "alt") return false;
  if (profile === "handy") return true;
  return input.coarsePointer;
}

export function readPhoneProfile(): boolean {
  const search = window.location.search;
  const qa = new URLSearchParams(search).get("qa") === "1";
  return phoneProfileActive({
    coarsePointer: window.matchMedia("(pointer: coarse)").matches,
    qa,
    search,
  });
}

export function activeProfileName(): "handy" | "alt" | "desktop" {
  const search = window.location.search;
  const qa = new URLSearchParams(search).get("qa") === "1";
  if (qa) return "desktop";
  if (readPhoneProfile()) return "handy";
  if (new URLSearchParams(search).get("profil") === "alt") return "alt";
  return "desktop";
}
