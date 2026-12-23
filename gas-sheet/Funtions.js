/**
 * Scans Column A against Column B and finds the best match for every row.
 * @customfunction
 */
function DEEP_COMPARE_COLUMNS(rangeA, rangeB) {
  // Clean up the input data
  const colA = rangeA.flat().filter(s => s !== "");
  const colB = rangeB.flat().filter(s => s !== "");
  
  return colA.map(nameA => {
    let bestScore = 0;
    let bestMatch = "No Match";

    colB.forEach(nameB => {
      const score = calculateSimilarity(nameA.toString(), nameB.toString());
      if (score > bestScore) {
        bestScore = score;
        bestMatch = nameB;
      }
    });

    // Returns: [Original Name, Best Match Found, Similarity %]
    return [bestMatch, (bestScore * 100).toFixed(1) + "%"];
  });
}

// Helper function for the math
function calculateSimilarity(s1, s2) {
  s1 = s1.toLowerCase().trim();
  s2 = s2.toLowerCase().trim();
  let costs = [];
  for (let i = 0; i <= s1.length; i++) {
    let lastValue = i;
    for (let j = 0; j <= s2.length; j++) {
      if (i == 0) costs[j] = j;
      else if (j > 0) {
        let newValue = costs[j - 1];
        if (s1.charAt(i - 1) != s2.charAt(j - 1))
          newValue = Math.min(Math.min(newValue, lastValue), costs[j]) + 1;
        costs[j - 1] = lastValue;
        lastValue = newValue;
      }
    }
    if (i > 0) costs[s2.length] = lastValue;
  }
  return (Math.max(s1.length, s2.length) - costs[s2.length]) / Math.max(s1.length, s2.length);
}