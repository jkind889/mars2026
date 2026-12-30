import {
  AboutPortrait,
  bio,
  FaqList,
  SocialLinks,
} from "@/components/about-content";

export default function AboutPage() {
  return (
    <main className="about-page">
      <div className="about-layout">
        <section className="about-visual" aria-label="Portrait">
          <div className="about-placeholder">
            <AboutPortrait />
          </div>
        </section>

        <div className="about-content">
          <section
            className="about-section about-bio"
            aria-labelledby="bio-title"
          >
            <p className="about-label" id="bio-title">
              Biography
            </p>
            <div className="about-copy">
              <p>{bio.headline}</p>
              <p>{bio.description}</p>
            </div>
          </section>

          <section
            className="about-section about-faq"
            aria-labelledby="faq-title"
          >
            <p className="about-label" id="faq-title">
              FAQ
            </p>
            <FaqList expandFirst />
          </section>

          <section
            className="about-section about-socials"
            aria-labelledby="socials-title"
          >
            <p className="about-label" id="socials-title">
              Socials
            </p>
            <SocialLinks />
          </section>
        </div>
      </div>
    </main>
  );
}
