export function detect(text, fallback = "en") {
  if (/[\u0900-\u097f]/.test(text)) return "hi";
  if (
    /\b(mera|meri|mere|kharab|karna|krna|nahi|nahin|hai|hain|paas|baje|shaam|subah|bijli|kitna|chahiye|karo|badlo|mat|haan|krdo)\b/i.test(
      text,
    )
  )
    return "hinglish";
  if (
    /\b(the|my|is|please|cancel|confirm|reschedule|at|near|does|leaking|not|broken|how|today|tomorrow)\b/i.test(
      text,
    )
  )
    return "en";
  return fallback;
}
export function timeFrom(text) {
  const value = text.trim();
  if (
    /maybe|around|after|before|शायद|लगभग|बाद|baad|pehle|[.:][0-9]*[1-9]/i.test(
      value,
    )
  )
    return null;
  const patterns = [
    [/\b(?:09|9|nine|nau)\b|नौ|९/i, "09:00"],
    [/\b(?:11|eleven|gyarah)\b|ग्यारह|११/i, "11:00"],
    [/\b(?:2|14|two)\b|\bdo baje|दो बजे|^दो$|२/i, "14:00"],
    [/\b(?:4|16|four|char|chaar)\b|चार|४/i, "16:00"],
  ];
  const hits = patterns.filter(([p]) => p.test(value));
  if (hits.length !== 1) return null;
  const slot = hits[0][1];
  if (
    +slot.slice(0, 2) < 12
      ? /pm|evening|shaam|शाम|रात/i.test(value)
      : /\bam\b|morning|subah|सुबह/i.test(value)
  )
    return null;
  return slot;
}
