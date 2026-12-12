import { navigation } from "../../docs/content";

export const dynamic = "force-static";
export function generateStaticParams() {
  return [{ lang: "ko.json" }, { lang: "en.json" }];
}

export async function GET(_: Request, { params }: { params: Promise<{ lang: string }> }) {
  const { lang } = await params;
  return Response.json(navigation(lang === "ko.json").flatMap((group) => group.pages));
}
