// See https://github.com/chromaui/chromatic-e2e/issues/453
it("captures scroll position of nested scroll container", () => {
  cy.visit("/scroll-containers");

  cy.get("#pane").scrollTo(240, 600);

  cy.get("#pane").should(($pane) => {
    expect($pane[0].scrollTop).to.equal(600);
    expect($pane[0].scrollLeft).to.equal(240);
  });
});
