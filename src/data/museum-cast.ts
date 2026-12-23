export type Role = "visitor" | "guide" | "guard" | "curator";

/** Someone in the museum you can talk to. */
export interface CastMember {
  id: string;
  name: string;
  role: Role;
  /** Their avatar in the people manifest. */
  avatar: string;
  /** What they wear while they look around. Everyone has a phone to take pictures with. */
  wears?: "headphones";
}

/** The people who work here, and the visitors. All of them are made up. */
export const CAST: CastMember[] = [
  { id: "jules", name: "Jules", role: "guide", avatar: "Business_Male_05" },
  { id: "frankie", name: "Frankie", role: "guard", avatar: "Security_Female_01" },
  { id: "remy", name: "Remy", role: "curator", avatar: "Male_Adult_13" },
  { id: "charlie", name: "Charlie", role: "visitor", avatar: "Business_Female_01" },
  { id: "mika", name: "Mika", role: "visitor", avatar: "Male_Adult_08" },
  { id: "noa", name: "Noa", role: "visitor", avatar: "Female_Adult_14" },
  { id: "kim", name: "Kim", role: "visitor", avatar: "Male_Adult_03" },
  { id: "billie", name: "Billie", role: "visitor", avatar: "Female_Adult_02" },
  { id: "ira", name: "Ira", role: "visitor", avatar: "Male_Adult_12", wears: "headphones" },
  { id: "sasha", name: "Sasha", role: "visitor", avatar: "Female_Adult_03" },
  { id: "toni", name: "Toni", role: "visitor", avatar: "Business_Male_07" },
  { id: "ari", name: "Ari", role: "visitor", avatar: "Female_Adult_06" },
  { id: "andy", name: "Andy", role: "visitor", avatar: "Male_Adult_04" },
  { id: "lou", name: "Lou", role: "visitor", avatar: "Female_Adult_11", wears: "headphones" },
];

/** The cast member with that id. Throws for an unknown id. */
export function castMember(id: string): CastMember {
  const member = CAST.find((candidate) => candidate.id === id);
  if (!member) throw new Error(`Nobody in the museum is called "${id}"`);
  return member;
}
