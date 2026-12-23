export type Role = "visitor" | "guide" | "guard" | "curator";

/** Someone in the museum you can talk to. */
export interface CastMember {
  id: string;
  name: string;
  role: Role;
  /** A few words on who they are, for the card you talk to them in. */
  about: string;
  /** Their avatar in the people manifest. */
  avatar: string;
  /** What they wear while they look around. Everyone has a phone to take pictures with. */
  wears?: "headphones";
}

/** The people who work here, and the visitors. All of them are made up. */
export const CAST: CastMember[] = [
  { id: "jules", name: "Jules", role: "guide", about: "Your guide", avatar: "Business_Male_05" },
  { id: "frankie", name: "Frankie", role: "guard", about: "Keeps an eye on the place", avatar: "Security_Female_01" },
  { id: "remy", name: "Remy", role: "curator", about: "Curator of the contributors' room", avatar: "Male_Adult_13" },
  { id: "charlie", name: "Charlie", role: "visitor", about: "Has an automation for everything", avatar: "Business_Female_01" },
  { id: "mika", name: "Mika", role: "visitor", about: "Nine speakers, five brands", avatar: "Male_Adult_08" },
  { id: "noa", name: "Noa", role: "visitor", about: "The kids own the queue", avatar: "Female_Adult_14" },
  { id: "kim", name: "Kim", role: "visitor", about: "40,000 songs on a server at home", avatar: "Male_Adult_03" },
  { id: "billie", name: "Billie", role: "visitor", about: "Radio, from breakfast to bedtime", avatar: "Female_Adult_02" },
  { id: "ira", name: "Ira", role: "visitor", about: "Listens late, on headphones", avatar: "Male_Adult_12", wears: "headphones" },
  { id: "sasha", name: "Sasha", role: "visitor", about: "Shares a house and a queue", avatar: "Female_Adult_03" },
  { id: "toni", name: "Toni", role: "visitor", about: "Retired, with a turntable", avatar: "Business_Male_07" },
  { id: "ari", name: "Ari", role: "visitor", about: "Only came along with Kim", avatar: "Female_Adult_06" },
  { id: "andy", name: "Andy", role: "visitor", about: "Hosts the parties", avatar: "Male_Adult_04" },
  { id: "lou", name: "Lou", role: "visitor", about: "Always halfway through an audiobook", avatar: "Female_Adult_11", wears: "headphones" },
];

/** The cast member with that id. Throws for an unknown id. */
export function castMember(id: string): CastMember {
  const member = CAST.find((candidate) => candidate.id === id);
  if (!member) throw new Error(`Nobody in the museum is called "${id}"`);
  return member;
}
