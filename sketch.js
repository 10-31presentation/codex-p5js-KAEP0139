const bodyWidth = 166;
const bodyHeight = 142;
let slimeX;
let slimeY;
let surprised = false;

function setup() {
  const canvas = createCanvas(400, 300);
  slimeX = width / 2;
  slimeY = height / 2;

  canvas.elt.addEventListener('mousemove', (event) => {
    slimeX = constrain(event.offsetX, bodyWidth / 2, width - bodyWidth / 2);
    slimeY = constrain(event.offsetY, bodyHeight / 2, height - bodyHeight / 2);
  });

  canvas.elt.addEventListener('click', () => {
    surprised = !surprised;
  });

  describe('白いキャンバスに、マウスを追いかけるスライム。クリックすると体の色と表情が切り替わります。');
}

function draw() {
  background(255);
  translate(slimeX, slimeY);

  noStroke();
  fill(surprised ? '#F6AACB' : '#8DDBF5');
  ellipse(0, 0, bodyWidth, bodyHeight);

  fill(surprised ? '#FFE4F0' : '#DDF7FF');
  ellipse(-34, -38, 39, 15);

  fill('#17394D');
  ellipse(-26, -5, 12, 17);
  ellipse(26, -5, 12, 17);

  if (surprised) {
    ellipse(0, 23, 16, 21);
    return;
  }

  noFill();
  stroke('#17394D');
  strokeWeight(4);
  arc(0, 12, 36, 30, 0, PI);
}
