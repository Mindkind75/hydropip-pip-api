const video = document.querySelector('#commercial');
const playButton = document.querySelector('.film-play');

if (video && playButton) {
  video.controls = false;
  playButton.hidden = false;

  playButton.addEventListener('click', async () => {
    video.controls = true;
    playButton.hidden = true;
    video.focus();
    try {
      await video.play();
    } catch {
      // The controls remain available if autoplay permissions or data settings delay playback.
    }
  });
}
