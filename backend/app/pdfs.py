from collections.abc import Callable
from io import BytesIO
from xml.sax.saxutils import escape

from reportlab.lib.enums import TA_LEFT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer

from .schemas import ApplicationPack, JobSearchResult, MasterProfile


def _safe(value: object) -> str:
    return escape(str(value))


def _paragraph(text: object, style: ParagraphStyle) -> Paragraph:
    safe_text = _safe(text).replace("\n", "<br/>")
    return Paragraph(safe_text, style)


def _build_pdf(draw: Callable[[SimpleDocTemplate, list], None]) -> bytes:
    output = BytesIO()
    document = SimpleDocTemplate(
        output,
        pagesize=A4,
        rightMargin=18 * mm,
        leftMargin=18 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title="Eddie application document",
    )
    story: list = []
    draw(document, story)
    document.build(story)
    return output.getvalue()


def create_cv_pdf(
    profile: MasterProfile,
    job: JobSearchResult,
    pack: ApplicationPack,
) -> bytes:
    styles = getSampleStyleSheet()
    title = ParagraphStyle(
        "EddieTitle",
        parent=styles["Title"],
        fontName="Helvetica-Bold",
        fontSize=20,
        leading=24,
        textColor="#1C2424",
    )
    heading = ParagraphStyle(
        "EddieHeading",
        parent=styles["Heading2"],
        fontName="Helvetica-Bold",
        fontSize=11,
        leading=14,
        textColor="#0F5C5B",
        spaceBefore=8,
        spaceAfter=4,
    )
    body = ParagraphStyle(
        "EddieBody",
        parent=styles["BodyText"],
        fontName="Helvetica",
        fontSize=9,
        leading=13,
        alignment=TA_LEFT,
        textColor="#263030",
    )

    def draw(document: SimpleDocTemplate, story: list) -> None:
        story.extend([
            _paragraph(profile.fullName, title),
            _paragraph(profile.headline, body),
            _paragraph(
                f"{profile.location} · {profile.email}",
                body,
            ),
            Spacer(1, 4 * mm),
            _paragraph(f"Application for {job.roleTitle} at {job.company}", heading),
            _paragraph(pack.tailoredCv.summary, body),
            _paragraph("Skills", heading),
            _paragraph(", ".join(pack.tailoredCv.skillsOrder), body),
        ])
        for section in pack.tailoredCv.sections:
            story.append(_paragraph(section.heading, heading))
            for item in section.items:
                story.append(_paragraph(item.title, body))
                if item.subtitle:
                    story.append(_paragraph(item.subtitle, body))
                for bullet in item.bullets:
                    story.append(_paragraph(f"• {bullet}", body))

        links = [
            profile.onlinePresence.github,
            profile.onlinePresence.portfolio,
            *[link.url for link in profile.onlinePresence.otherLinks],
        ]
        if any(links):
            story.append(_paragraph("Links", heading))
            for link in links:
                if link:
                    story.append(_paragraph(link, body))

    return _build_pdf(draw)


def create_cover_letter_pdf(
    profile: MasterProfile,
    job: JobSearchResult,
    pack: ApplicationPack,
) -> bytes:
    styles = getSampleStyleSheet()
    title = ParagraphStyle(
        "CoverTitle",
        parent=styles["Title"],
        fontName="Helvetica-Bold",
        fontSize=18,
        leading=22,
        textColor="#1C2424",
    )
    body = ParagraphStyle(
        "CoverBody",
        parent=styles["BodyText"],
        fontName="Helvetica",
        fontSize=10,
        leading=15,
        textColor="#263030",
    )

    def draw(document: SimpleDocTemplate, story: list) -> None:
        story.extend([
            _paragraph(f"{profile.fullName} — {job.roleTitle}", title),
            _paragraph(f"{profile.email} · {profile.location}", body),
            Spacer(1, 8 * mm),
            _paragraph(pack.coverLetter, body),
        ])

    return _build_pdf(draw)
