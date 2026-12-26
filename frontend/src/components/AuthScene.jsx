const at = (ms) => ({ '--at': ms });

function ReportCard({ y, delay, who, how, number }) {
  return (
    <g className="s-card" style={at(delay)}>
      <rect className="card-box" x="2" y={y} width="196" height="74" rx="12" />
      <text x="18" y={y + 24}>{who}</text>
      <text className="t-small" x="18" y={y + 42}>{how}</text>
      <text className="number" x="18" y={y + 61}>{number}</text>
    </g>
  );
}

/** Picture beside the login: three people report the same number in three notations, and it becomes one case. */
export default function AuthScene() {
  return (
    <svg className="scene" viewBox="0 0 640 286" role="img" aria-label="Three separate reports contain the same phone number. They are connected and become one case.">
      <ReportCard y={2} delay={250} who="Prize call, Lahore" how="Reported on Monday" number="0333-555 0404" />
      <ReportCard y={104} delay={420} who="Fake courier, Karachi" how="Reported on Wednesday" number="+92 333 5550404" />
      <ReportCard y={206} delay={590} who="Loan offer, Multan" how="Reported on Friday" number="0333 555 04 04" />
      {[39, 141, 243].map((y, i) => <path key={y} className="wire" pathLength="1" style={at(1150 + i * 130)} d={`M198,${y} C248,${y} 238,143 282,143`} />)}
      <g className="s-detail" style={at(1650)}>
        <rect className="detail-box" x="282" y="113" width="142" height="60" rx="12" />
        <text className="t-small" x="298" y="137">Same phone number</text>
        <text className="number" x="298" y="157">92 333 5550404</text>
      </g>
      <path className="wire" pathLength="1" style={at(2100)} d="M424,143 L478,143" />
      <g className="s-case" style={at(2550)}>
        <rect className="case-box" x="478" y="103" width="160" height="80" rx="14" />
        <text className="case-text" x="496" y="133" fontWeight="600">One case</text>
        <text className="case-text" x="496" y="152">3 reports, 1 officer</text>
        <text className="case-text" x="496" y="169">Everyone is informed</text>
      </g>
    </svg>
  );
}
