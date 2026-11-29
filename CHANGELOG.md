# Changelog

## [0.4.0](https://github.com/uvw/polymine/compare/v0.3.0...v0.4.0) (2026-11-29)

### Features

- **core:** win when the flags sit on exactly the mines
  ([#75](https://github.com/uvw/polymine/issues/75))
  ([3170dd9](https://github.com/uvw/polymine/commit/3170dd9b2740b33ecebbce880b2061cdb175ea7b))

## [0.3.0](https://github.com/uvw/polymine/compare/v0.2.0...v0.3.0) (2026-11-29)

### Features

- **app:** install and label the app in every language it speaks
  ([#53](https://github.com/uvw/polymine/issues/53))
  ([3f3c641](https://github.com/uvw/polymine/commit/3f3c6410d2f8ba5227a19a4ec756e298fd5ee5af))
- **ui:** mirror the window for right-to-left languages
  ([#50](https://github.com/uvw/polymine/issues/50))
  ([427e055](https://github.com/uvw/polymine/commit/427e0550148c934dc5141f0c6a4a8e8a9cd987d4))
- **ui:** plural forms, localized numbers, and whole sentences for translation
  ([#46](https://github.com/uvw/polymine/issues/46))
  ([958c9f8](https://github.com/uvw/polymine/commit/958c9f80f1e1a5028efd7e9c717719ecf5affe20))
- **ui:** translate polymine into 17 languages
  ([#54](https://github.com/uvw/polymine/issues/54))
  ([82d9de4](https://github.com/uvw/polymine/commit/82d9de42e0c5578e731e2a9363f0468c5f166d13))

### Bug fixes

- **app:** send errors to the UI as codes it words in the player's language
  ([#48](https://github.com/uvw/polymine/issues/48))
  ([6b76bdf](https://github.com/uvw/polymine/commit/6b76bdfbbc8b0d97b0e19710b8b6638b2ea99daf))
- **deps:** bump tauri from 2.12.6 to 2.12.7 in the tauri group across 1
  directory ([#57](https://github.com/uvw/polymine/issues/57))
  ([feeb265](https://github.com/uvw/polymine/commit/feeb2654b6a6ada4089c055e0984e6375381ccde))
- **deps:** bump the cargo group across 1 directory with 2 updates
  ([#59](https://github.com/uvw/polymine/issues/59))
  ([abac84d](https://github.com/uvw/polymine/commit/abac84de9ad81957cffc84be7dd70e9556d1904a))
- **themes:** word the reasons a theme didn't load in the player's language
  ([#49](https://github.com/uvw/polymine/issues/49))
  ([172f32a](https://github.com/uvw/polymine/commit/172f32a86ada15dca77cc36be80f94b3f691c80a))
- **ui:** keep the toolbar's buttons off the timer in a narrow window
  ([#56](https://github.com/uvw/polymine/issues/56))
  ([6de8216](https://github.com/uvw/polymine/commit/6de82167738d35508b8d6c10c4acc6de302a6945))
- **ui:** make room for longer translated text
  ([#51](https://github.com/uvw/polymine/issues/51))
  ([380acfc](https://github.com/uvw/polymine/commit/380acfcb36dcd3ab6e47203bf9e82f1c583127a7))

## [0.2.0](https://github.com/uvw/polymine/compare/v0.1.1...v0.2.0) (2026-11-24)

### Features

- **cli:** switch a running instance's theme and ask it for its folders
  ([#41](https://github.com/uvw/polymine/issues/41))
  ([b6a857e](https://github.com/uvw/polymine/commit/b6a857ee802d9295302fb30f5d4f718945d20639))
- **macos:** show the theme's icon in the dock
  ([#40](https://github.com/uvw/polymine/issues/40))
  ([bb21340](https://github.com/uvw/polymine/commit/bb21340d7214602f655ed5686cb6a89f275c55d0))

### Bug fixes

- **app:** answer and recover when a command panics
  ([#39](https://github.com/uvw/polymine/issues/39))
  ([0d31b1b](https://github.com/uvw/polymine/commit/0d31b1bfd11f24a898e1e3e09f143b7b58a13529))
- clear the open code scanning and dependabot findings
  ([#33](https://github.com/uvw/polymine/issues/33))
  ([7dde91b](https://github.com/uvw/polymine/commit/7dde91b9dfcbedabc61412b60d14e98166c2deb1))
- **deps:** update cookie to 0.18.3 for RUSTSEC-2026-0594
  ([#31](https://github.com/uvw/polymine/issues/31))
  ([2b75eec](https://github.com/uvw/polymine/commit/2b75eecd03e44d02b12299ce9478c810a1dc8ea3))
- **macos:** keep the traffic lights still while the window resizes
  ([#35](https://github.com/uvw/polymine/issues/35))
  ([9f7d8b0](https://github.com/uvw/polymine/commit/9f7d8b0d90c5b15d32534355d31cc2592e799da9))
- **themes:** refuse svg references outside the file
  ([#38](https://github.com/uvw/polymine/issues/38))
  ([1a618d1](https://github.com/uvw/polymine/commit/1a618d185384f2a3a7edd403313d0a5808f9a1c5))
- **ui:** hit-test the board only for pointer moves that need it
  ([#30](https://github.com/uvw/polymine/issues/30))
  ([ea93034](https://github.com/uvw/polymine/commit/ea9303488bab5e90dc8ee578222c444a677b39b2))
- **ui:** resize the board's canvas once a window resize settles
  ([#36](https://github.com/uvw/polymine/issues/36))
  ([ddb6a31](https://github.com/uvw/polymine/commit/ddb6a3162edf95e60d2d6964d51c4ec301200ce0))
- **ui:** stop pixi's system ticker so an idle board draws no frames
  ([#29](https://github.com/uvw/polymine/issues/29))
  ([f3f1c2b](https://github.com/uvw/polymine/commit/f3f1c2b4e26865222de39d72160713189be22a4f))
- **ui:** stop the pause animation once it has settled and while the window is
  away ([#34](https://github.com/uvw/polymine/issues/34))
  ([2c919ed](https://github.com/uvw/polymine/commit/2c919edfd08c59ec1ae176d67ab2309caa0c01d1))

## [0.1.1](https://github.com/uvw/polymine/compare/v0.1.0...v0.1.1) (2026-11-23)

### Bug fixes

- **ui:** hide a pinned hint while the game is paused
  ([#24](https://github.com/uvw/polymine/issues/24))
  ([358b5b8](https://github.com/uvw/polymine/commit/358b5b8b458b4f0fb4724a7a6e8eb19b8410d140))
- **ui:** link the repository from the About dialog
  ([#27](https://github.com/uvw/polymine/issues/27))
  ([7909d80](https://github.com/uvw/polymine/commit/7909d806dc7a4629ad03b56b703bc1a7ea4a158c))

## [0.1.0](https://github.com/uvw/polymine/releases/tag/v0.1.0) (2026-11-23)

The first public release.

### Features

- Minesweeper on 18 tilings, from squares and hexagons to herringbone bricks,
  kites, pentagon florets, and snub squares, each rated for complexity.
- Beginner, Amateur, Professional, and Crazy levels, plus custom boards, and a
  first click that's never a mine.
- Flags, optional question marks, and smart click.
- An assistant that shows the next safe move or plays the whole game.
- Statistics and a champions table for each tiling and level.
- 31 built-in themes with a page of their own, and themes you make yourself as
  folders of CSS variables.
- A daily check for signed updates, which install when you choose to. Settings
  can turn the check off.
- `polymine-cli`, so scripts and coding agents can play from a terminal.
- On Windows, the taskbar shows the theme's icon, and a startup failure shows in
  a message box.
