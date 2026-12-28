/** Start of the program: registers the chapters, loads the room, shows the opening. */
import 'katex/dist/katex.min.css';
import './styles.css';
import { App } from './app/app';
import { h } from './ui/dom';
import { AirChapter } from './chapters/ch01';
import { FollowChapter } from './chapters/ch02';
import { MaxwellChapter } from './chapters/ch03';
import { CollisionChapter } from './chapters/ch04';
import { BoltzmannChapter } from './chapters/boltzmann';
import { EntropyChapter } from './chapters/ch06';
import { KnudsenChapter } from './chapters/ch07';
import { SurfaceChapter } from './chapters/ch08';
import { DsmcChapter } from './chapters/ch09';
import { FluidsChapter } from './chapters/ch10';
import { FutureChapter } from './chapters/ch11';

const host = document.getElementById('app')!,
  boot = document.getElementById('boot')!,
  still = location.search.includes('still');
const fail = (msg: string) => {
  (boot.querySelector('#bootmsg') as HTMLElement).textContent = msg;
};

function start(): void {
  let app: App;
  try {
    app = new App(host);
  } catch (e) {
    console.error(e);
    document.documentElement.classList.add('plain'); // shows the chapters in words, see index.html
    fail(
      'This laboratory needs WebGL 2. Please open it in a current version of Chrome, Edge, Firefox or Safari, with hardware acceleration turned on.',
    );
    return;
  }
  document.getElementById('outline')?.remove();
  (window as unknown as { mu: App }).mu = app;
  const air = new AirChapter(app);
  app.register([
    air,
    new FollowChapter(app),
    new MaxwellChapter(app),
    new CollisionChapter(app),
    new BoltzmannChapter(app),
    new EntropyChapter(app),
    new KnudsenChapter(app),
    new SurfaceChapter(app),
    new DsmcChapter(app),
    new FluidsChapter(app),
    new FutureChapter(app),
  ]);
  const progress = (p: number) => boot.style.setProperty('--p', String(p)),
    done = () => {
      boot.style.opacity = '0';
      setTimeout(() => boot.remove(), 900);
      if (!still) app.stage.start();
    };
  const id = location.hash.slice(1);
  if (app.chapters.some((c) => c.id === id)) {
    void app.goto(id, true).then(done);
    return;
  }
  void AirChapter.load(app, progress)
    .then(async () => {
      await app.goto('air', true);
      host.classList.add('opening');
      app.layout();
      const gone = () => {
        box.classList.add('gone');
        host.classList.remove('opening');
        app.layout();
        setTimeout(() => box.remove(), 900);
      };
      const box = h(
        'div',
        { class: 'open1' },
        h('h1', null, 'The Molecular Universe'),
        h('p', { class: 'sub' }, 'From individual molecules to the Boltzmann equation'),
        h('p', { class: 'by' }, 'Created by Dr. Ehsan Roohi, University of Massachusetts Amherst'),
        h(
          'div',
          { class: 'row' },
          h('button', { class: 'btn main', type: 'button', onclick: gone }, 'Enter the room'),
          h(
            'button',
            {
              class: 'btn',
              type: 'button',
              onclick: () => {
                gone();
                app.startTour();
              },
            },
            'Take the tour',
          ),
          h(
            'button',
            {
              class: 'btn',
              type: 'button',
              onclick: () => {
                gone();
                app.open('index');
              },
            },
            'Choose a chapter',
          ),
        ),
      );
      host.append(box);
      air.opening(() => undefined);
      done();
    })
    .catch((e) => {
      console.error(e);
      fail('The room could not be loaded. Reload the page, or open a chapter directly.');
    });
}
start();
