import { LandingPage } from "../components/site/landing";
import { benchmarkSummary } from "./benchmarks";

export default function Home() {
  return <LandingPage benchmarks={benchmarkSummary()} />;
}
