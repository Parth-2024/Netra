/** Collects streamed text and hands back whole sentences, so speech can start early. */
export class SentenceSplitter {
  private rest = "";

  push(text: string): string[] {
    this.rest += text;
    const sentences: string[] = [];
    // A sentence ends at punctuation followed by a space. The space matters: "3.5" isn't an end.
    const end = /[.!?…]["'”’)]*\s+|\n+/g;
    let from = 0;
    for (let match = end.exec(this.rest); match; match = end.exec(this.rest)) {
      const sentence = this.rest.slice(from, end.lastIndex).trim();
      if (/\b(Mr|Mrs|Ms|Dr|St)\.$/.test(sentence)) continue;
      if (sentence) sentences.push(sentence);
      from = end.lastIndex;
    }
    this.rest = this.rest.slice(from);
    return sentences;
  }

  flush(): string[] {
    const last = this.rest.trim();
    this.rest = "";
    return last ? [last] : [];
  }
}
