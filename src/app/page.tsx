import { Navbar } from "@/components/marketing/Navbar";
import { Hero } from "@/components/marketing/Hero";
import { StatementReveal } from "@/components/marketing/StatementReveal";
import { LayersBand } from "@/components/marketing/LayersBand";
import { BillboardShowcase } from "@/components/marketing/BillboardShowcase";
import { Workflow } from "@/components/marketing/Workflow";
import { LocalFirst } from "@/components/marketing/LocalFirst";
import { BuildStatus } from "@/components/marketing/BuildStatus";
import { Pricing } from "@/components/marketing/Pricing";
import { Faq } from "@/components/marketing/Faq";
import { FinalCta } from "@/components/marketing/FinalCta";
import { Footer } from "@/components/marketing/Footer";

export default function HomePage() {
  return (
    <>
      <Navbar />
      <main id="main">
        <Hero />
        <StatementReveal />
        <LayersBand />
        <BillboardShowcase />
        <Workflow />
        <LocalFirst />
        <BuildStatus />
        <Pricing />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </>
  );
}
