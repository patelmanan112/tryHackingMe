import type { Paragraph as DocxParagraph } from "docx";
import type { ProviderPublicInfo } from "../../../shared/providerInfo.js";
import type { EditableBriefState } from "./formatCopy.js";

function toSlug(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "project-brief"
  );
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

/**
 * Generates plain-language, client-ready summary notes highlighting confirmed
 * client demand points, assumptions/risks to review, and ranked open questions.
 */
export function buildShareableClientNotes(brief: EditableBriefState): string {
  const confirmed = brief.findings.filter((f) => f.status === "CONFIRMED");
  const unclear = brief.findings.filter((f) => f.status === "UNCLEAR");
  const missing = brief.findings.filter((f) => f.status === "MISSING");
  const contradictions = brief.contradictions ?? [];
  const pendingReviewsCount = (brief.pendingAnswerReviews ?? []).filter(
    (item) => item.status === "pending"
  ).length;

  const lines: string[] = [
    `Hi — here is a clear recap of what we captured for "${brief.projectTitle}" along with a few notes and open items to confirm before we lock scope and timeline:`,
    ...(pendingReviewsCount > 0
      ? [
          "",
          `Note: ${pendingReviewsCount} client answer${pendingReviewsCount === 1 ? "" : "s"} awaiting review (not included below until confirmed).`,
        ]
      : []),
    "",
    "1. CONFIRMED POINTS FROM YOUR REQUEST",
  ];

  if (confirmed.length === 0) {
    lines.push("- No points are locked as confirmed yet; see the open questions below.");
  } else {
    for (const item of confirmed) {
      const quoteStr = item.quotes[0] ? ` (based on: "${item.quotes[0]}")` : "";
      const tag = item.origin === "user" ? " [Team-confirmed note — please verify]" : "";
      lines.push(`- ${item.category}: ${item.explanation}${quoteStr}${tag}`);
    }
  }

  if (brief.checklist.length > 0) {
    lines.push("", "2. CONFIRMED DELIVERABLES CHECKLIST");
    for (const check of brief.checklist) {
      const tag =
        check.origin === "user" ? " [Added by team — please confirm inclusion]" : "";
      lines.push(`- ${check.title}${tag}`);
    }
  }

  lines.push("", "3. NOTES, ASSUMPTIONS & ITEMS TO DOUBLE-CHECK");
  if (contradictions.length > 0) {
    for (const c of contradictions) {
      lines.push(
        `- Scope/Timeline Note (${c.category}): ${c.explanation} Suggested approach: ${c.recommendation}`
      );
    }
  }
  for (const u of unclear) {
    const qStr = u.quotes[0] ? ` ("${u.quotes[0]}")` : "";
    lines.push(`- Clarification needed on ${u.category}${qStr}: ${u.explanation}`);
  }
  for (const m of missing) {
    lines.push(`- To be confirmed — ${m.category}: ${m.explanation}`);
  }
  if (brief.exclusions.length > 0) {
    for (const ex of brief.exclusions) {
      lines.push(`- Currently excluded unless scoped separately: ${ex.label} (${ex.rationale})`);
    }
  }
  if (
    contradictions.length === 0 &&
    unclear.length === 0 &&
    missing.length === 0 &&
    brief.exclusions.length === 0
  ) {
    lines.push("- No unresolved risks or exclusions noted.");
  }

  if (brief.questions.length > 0) {
    lines.push("", "4. QUICK QUESTIONS BEFORE FINAL QUOTE & KICKOFF");
    for (let i = 0; i < brief.questions.length; i++) {
      const q = brief.questions[i]!;
      lines.push(`${i + 1}. [${q.blockerLevel.toUpperCase()}] ${q.question}`);
    }
  }

  if ((brief.answeredQuestions?.length ?? 0) > 0) {
    lines.push("", "5. CLIENT ANSWERS & MESSAGE RECEIVED");
    for (const ans of brief.answeredQuestions!) {
      lines.push(`- Q: ${ans.question} -> Answer: ${ans.answer}`);
      if (ans.clientMessage) {
        lines.push(`  Client message: ${ans.clientMessage}`);
      }
    }
  }

  lines.push(
    "",
    "Please reply directly to any point above so we can finalize the milestone plan and launch schedule."
  );

  return lines.join("\n");
}

export async function createConfirmedBriefDocxBlob(
  brief: EditableBriefState,
  meta: { provider: ProviderPublicInfo }
): Promise<Blob> {
  const {
    AlignmentType,
    BorderStyle,
    Document,
    HeadingLevel,
    Packer,
    Paragraph,
    TextRun,
  } = await import("docx");
  const confirmed = brief.findings.filter((f) => f.status === "CONFIRMED");
  const unclear = brief.findings.filter((f) => f.status === "UNCLEAR");
  const missing = brief.findings.filter((f) => f.status === "MISSING");
  const contradictions = brief.contradictions ?? [];
  const pendingReviewsCount = (brief.pendingAnswerReviews ?? []).filter(
    (item) => item.status === "pending"
  ).length;
  const clientNotes = buildShareableClientNotes(brief);

  const sectionHeading = (title: string) =>
    new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 260, after: 100 },
      border: {
        bottom: {
          color: "D6CFC2",
          space: 4,
          style: BorderStyle.SINGLE,
          size: 6,
        },
      },
      children: [
        new TextRun({
          text: title,
          bold: true,
          color: "1F1B16",
          size: 26,
        }),
      ],
    });

  const children: DocxParagraph[] = [
    new Paragraph({
      heading: HeadingLevel.HEADING_1,
      spacing: { after: 80 },
      children: [
        new TextRun({
          text: brief.projectTitle,
          bold: true,
          color: "1F1B16",
          size: 36,
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 200 },
      children: [
        new TextRun({
          text: `BriefReady Confirmed Scope & Client Notes · DRAFT FOR REVIEW · Provider: ${meta.provider.name}${
            pendingReviewsCount > 0
              ? ` · ${pendingReviewsCount} client answer${pendingReviewsCount === 1 ? "" : "s"} awaiting review`
              : ""
          }`,
          italics: true,
          color: "5E554A",
          size: 20,
        }),
      ],
    }),
    sectionHeading("Executive Summary"),
    new Paragraph({
      spacing: { after: 160 },
      children: [
        new TextRun({
          text: brief.summary,
          color: "1F1B16",
          size: 22,
        }),
      ],
    }),
    sectionHeading(`Confirmed Client Points (${confirmed.length})`),
  ];

  if (confirmed.length === 0) {
    children.push(
      new Paragraph({
        text: "No client points have been confirmed with verbatim evidence yet.",
        spacing: { after: 100 },
      })
    );
  } else {
    for (const f of confirmed) {
      const originLabel = f.origin === "user" ? " [Team-added/edited]" : " [Client-confirmed]";
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 60 },
          children: [
            new TextRun({ text: `${f.category}: `, bold: true, color: "166534", size: 22 }),
            new TextRun({ text: `${f.explanation}${originLabel}`, color: "1F1B16", size: 22 }),
          ],
        })
      );
      if (f.quotes.length > 0) {
        children.push(
          new Paragraph({
            indent: { left: 420 },
            spacing: { after: 100 },
            children: [
              new TextRun({
                text: `Evidence quote: ${f.quotes.map((q) => `"${q}"`).join(" | ")}`,
                italics: true,
                color: "5E554A",
                size: 20,
              }),
            ],
          })
        );
      }
    }
  }

  children.push(sectionHeading(`Confirmed Deliverable Checklist (${brief.checklist.length})`));
  if (brief.checklist.length === 0) {
    children.push(
      new Paragraph({
        text: "Checklist items will populate as requirements are confirmed.",
        spacing: { after: 100 },
      })
    );
  } else {
    for (const item of brief.checklist) {
      const statusMark = item.completed ? "[Done]" : "[ ]";
      const tag = item.origin === "user" ? " (Team-added — needs client approval)" : "";
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 70 },
          children: [
            new TextRun({ text: `${statusMark} `, bold: true, color: "1D4ED8", size: 22 }),
            new TextRun({ text: `${item.title}${tag}`, color: "1F1B16", size: 22 }),
          ],
        })
      );
    }
  }

  children.push(sectionHeading("Shareable Client Notes & Next Steps"));
  for (const line of clientNotes.split("\n")) {
    if (!line.trim()) continue;
    children.push(
      new Paragraph({
        spacing: { after: 70 },
        children: [
          new TextRun({
            text: line,
            color: "1F1B16",
            size: 21,
          }),
        ],
      })
    );
  }

  if (contradictions.length > 0 || unclear.length > 0 || missing.length > 0) {
    children.push(sectionHeading("Open Clarifications & Risk Flags"));
    for (const c of contradictions) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 80 },
          children: [
            new TextRun({
              text: `[${c.severity.toUpperCase()} RISK] ${c.title}: `,
              bold: true,
              color: "B45309",
              size: 21,
            }),
            new TextRun({
              text: `${c.explanation} Recommendation: ${c.recommendation}`,
              color: "1F1B16",
              size: 21,
            }),
          ],
        })
      );
    }
    for (const q of brief.questions) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 70 },
          children: [
            new TextRun({
              text: `Q${q.rank} [${q.blockerLevel.toUpperCase()}]: `,
              bold: true,
              color: "B91C1C",
              size: 21,
            }),
            new TextRun({
              text: q.question,
              color: "1F1B16",
              size: 21,
            }),
          ],
        })
      );
    }
  }

  if (brief.milestones.length > 0 || brief.exclusions.length > 0) {
    children.push(sectionHeading("Proposed Milestones & Explicit Exclusions (Team Draft)"));
    for (const ms of brief.milestones) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 60 },
          children: [
            new TextRun({ text: `${ms.phase} (${ms.estimate}): `, bold: true, size: 21 }),
            new TextRun({ text: ms.deliverables, size: 21 }),
          ],
        })
      );
    }
    for (const ex of brief.exclusions) {
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 60 },
          children: [
            new TextRun({ text: `Out of scope — ${ex.label}: `, bold: true, size: 21 }),
            new TextRun({ text: ex.rationale, size: 21 }),
          ],
        })
      );
    }
  }

  children.push(sectionHeading("Change requests"));
  const docxChangeRequests = brief.changeRequests ?? [];
  if (docxChangeRequests.length === 0) {
    children.push(
      new Paragraph({
        text: brief.lockedScope
          ? `No change requests logged since scope lock (${brief.lockedScope.lockedAt.slice(0, 10)}).`
          : "Scope not locked — no change requests logged.",
        spacing: { after: 100 },
      })
    );
  } else {
    for (const cr of docxChangeRequests) {
      const ev = cr.evidenceQuote ? ` · Evidence: "${cr.evidenceQuote}"` : "";
      children.push(
        new Paragraph({
          bullet: { level: 0 },
          spacing: { after: 70 },
          children: [
            new TextRun({
              text: `[${cr.verdict} -> ${cr.decision}] `,
              bold: true,
              color: "1D4ED8",
              size: 21,
            }),
            new TextRun({
              text: `"${cr.clientWords}" (${cr.detectedAt.slice(0, 16).replace("T", " ")})${ev}`,
              color: "1F1B16",
              size: 21,
            }),
          ],
        })
      );
    }
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 240 },
      children: [
        new TextRun({
          text: `Generated by BriefReady on ${new Date().toISOString().slice(0, 10)}`,
          color: "7B7266",
          size: 18,
          italics: true,
        }),
      ],
    })
  );

  const doc = new Document({
    sections: [{ children }],
  });

  return Packer.toBlob(doc);
}

export async function createConfirmedBriefPdfBlob(
  brief: EditableBriefState,
  meta: { provider: ProviderPublicInfo }
): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 46;
  const maxWidth = pageWidth - margin * 2;
  let y = 54;

  const ensureSpace = (needed = 24) => {
    if (y + needed > pageHeight - 48) {
      doc.addPage();
      y = 50;
    }
  };

  const writeWrapped = (
    text: string,
    opts: { size?: number; bold?: boolean; color?: [number, number, number]; indent?: number; gap?: number } = {}
  ) => {
    const size = opts.size ?? 10.5;
    const indent = opts.indent ?? 0;
    doc.setFont("helvetica", opts.bold ? "bold" : "normal");
    doc.setFontSize(size);
    const [r, g, b] = opts.color ?? [31, 27, 22];
    doc.setTextColor(r, g, b);
    const lines = doc.splitTextToSize(text, maxWidth - indent) as string[];
    const lineHeight = size * 1.42;
    for (const line of lines) {
      ensureSpace(lineHeight + 4);
      doc.text(line, margin + indent, y);
      y += lineHeight;
    }
    y += opts.gap ?? 4;
  };

  const writeHeading = (title: string, color: [number, number, number] = [31, 27, 22]) => {
    ensureSpace(34);
    y += 8;
    writeWrapped(title, { size: 13, bold: true, color, gap: 2 });
    doc.setDrawColor(214, 207, 194);
    doc.line(margin, y, pageWidth - margin, y);
    y += 12;
  };

  const pendingReviewsCount = (brief.pendingAnswerReviews ?? []).filter(
    (item) => item.status === "pending"
  ).length;

  writeWrapped(brief.projectTitle, { size: 18, bold: true, color: [31, 27, 22], gap: 4 });
  writeWrapped(
    `BriefReady Confirmed Scope & Client Notes · DRAFT FOR REVIEW · Engine: ${meta.provider.name}${
      pendingReviewsCount > 0
        ? ` · ${pendingReviewsCount} client answer${pendingReviewsCount === 1 ? "" : "s"} awaiting review`
        : ""
    }`,
    { size: 9.5, color: [94, 85, 74], gap: 10 }
  );

  writeHeading("Executive Summary");
  writeWrapped(brief.summary, { size: 10.5, gap: 8 });

  const confirmed = brief.findings.filter((f) => f.status === "CONFIRMED");
  writeHeading(`Confirmed Client Points (${confirmed.length})`, [22, 101, 52]);
  if (confirmed.length === 0) {
    writeWrapped("No points confirmed yet.", { color: [94, 85, 74] });
  } else {
    for (const f of confirmed) {
      const originLabel = f.origin === "user" ? " [Team-edited]" : "";
      writeWrapped(`• ${f.category}: ${f.explanation}${originLabel}`, { bold: false, gap: 2 });
      if (f.quotes.length > 0) {
        writeWrapped(`Evidence: "${f.quotes.join('" | "')}"`, {
          size: 9.5,
          color: [94, 85, 74],
          indent: 14,
          gap: 6,
        });
      }
    }
  }

  writeHeading(`Confirmed Deliverables Checklist (${brief.checklist.length})`, [29, 78, 216]);
  if (brief.checklist.length === 0) {
    writeWrapped("No confirmed deliverables in checklist yet.", { color: [94, 85, 74] });
  } else {
    for (const item of brief.checklist) {
      const prefix = item.completed ? "[x]" : "[ ]";
      const tag = item.origin === "user" ? " [Team-added]" : "";
      writeWrapped(`${prefix} ${item.title}${tag}`, { gap: 4 });
    }
  }

  writeHeading("Shareable Client Notes & Open Questions", [180, 83, 9]);
  for (const line of buildShareableClientNotes(brief).split("\n")) {
    if (!line.trim()) {
      y += 4;
      continue;
    }
    writeWrapped(line, { size: 10, gap: 2 });
  }

  writeHeading("Change requests", [29, 78, 216]);
  const pdfChangeRequests = brief.changeRequests ?? [];
  if (pdfChangeRequests.length === 0) {
    writeWrapped(
      brief.lockedScope
        ? `No change requests logged since scope lock (${brief.lockedScope.lockedAt.slice(0, 10)}).`
        : "Scope not locked — no change requests logged.",
      { color: [94, 85, 74] }
    );
  } else {
    for (const cr of pdfChangeRequests) {
      const ev = cr.evidenceQuote ? ` · Evidence: "${cr.evidenceQuote}"` : "";
      writeWrapped(
        `• [${cr.verdict} -> ${cr.decision}] (${cr.detectedAt.slice(0, 16).replace("T", " ")}): "${cr.clientWords}"${ev}`,
        { gap: 4 }
      );
    }
  }

  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(123, 114, 102);
    doc.text(
      `BriefReady Client Brief · Draft for review · Page ${p} of ${pageCount}`,
      margin,
      pageHeight - 24
    );
  }

  return doc.output("blob");
}

export async function downloadConfirmedBriefDocx(
  brief: EditableBriefState,
  meta: { provider: ProviderPublicInfo }
): Promise<void> {
  const blob = await createConfirmedBriefDocxBlob(brief, meta);
  triggerBlobDownload(blob, `${toSlug(brief.projectTitle)}-confirmed-brief.docx`);
}

export async function downloadConfirmedBriefPdf(
  brief: EditableBriefState,
  meta: { provider: ProviderPublicInfo }
): Promise<void> {
  const blob = await createConfirmedBriefPdfBlob(brief, meta);
  triggerBlobDownload(blob, `${toSlug(brief.projectTitle)}-confirmed-brief.pdf`);
}
