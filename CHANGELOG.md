# Changelog

## [0.5.2](https://github.com/uvw/polymine/compare/v0.5.1...v0.5.2) (2026-12-22)

### Bug fixes

- **windows:** give the setup program Polymine's icon
  ([#128](https://github.com/uvw/polymine/issues/128))
  ([b55a1e0](https://github.com/uvw/polymine/commit/b55a1e030c7872340bfb0f404de9670be7490a25))

## [0.5.1](https://github.com/uvw/polymine/compare/v0.5.0...v0.5.1) (2026-12-22)

### Bug fixes

- **ui:** paint all eight spikes of the app icon
  ([#125](https://github.com/uvw/polymine/issues/125))
  ([72c5b14](https://github.com/uvw/polymine/commit/72c5b14cf25b68ab8fd2dc15663d9161cb13e196))

## [0.5.0](https://github.com/uvw/polymine/compare/v0.4.0...v0.5.0) (2026-12-21)

### Features

- **windows:** import an installed copy's data into the store edition
  ([#117](https://github.com/uvw/polymine/issues/117))
  ([a4fc34f](https://github.com/uvw/polymine/commit/a4fc34f6bd3527bb7c63d4dce5347ad5089a8473))
- **windows:** keep a microsoft store copy apart from an installed one
  ([#113](https://github.com/uvw/polymine/issues/113))
  ([064f882](https://github.com/uvw/polymine/commit/064f8823b911d8db61ac52ddb0913389ecd8e6f3))

### Bug fixes

- **deps:** update every npm package, svelte 5.63 and astro 7.5 included
  ([#101](https://github.com/uvw/polymine/issues/101))
  ([40224e7](https://github.com/uvw/polymine/commit/40224e74a2165462ede6d8210208d920cbfbefaf))
- **deps:** update every rust crate, tauri to 2.13, and rust to 1.100.1
  ([#99](https://github.com/uvw/polymine/issues/99))
  ([8abc4b7](https://github.com/uvw/polymine/commit/8abc4b7798786662e2e3f306745b7caa2f86edda))
- **deps:** update specta to rc.29 and tauri-specta to rc.30
  ([#107](https://github.com/uvw/polymine/issues/107))
  ([98c3c11](https://github.com/uvw/polymine/commit/98c3c11a54d81f27bfbbf273c776a2081fc5915b))
- **windows:** finish an interrupted store import, and build the store package
  ([#122](https://github.com/uvw/polymine/issues/122))
  ([3aa297b](https://github.com/uvw/polymine/commit/3aa297b2a46385b718393bd568f610e83f69393b))

## [0.4.0](https://github.com/uvw/polymine/compare/v0.3.0...v0.4.0) (2026-11-29)

### Features

- **core:** win when the flags sit on exactly the mines
  ([#75](https://github.com/uvw/polymine/issues/75))
  ([8e9efc4](https://github.com/uvw/polymine/commit/8e9efc4bcad00e6bae2afc0bbefaea27c171b7e0))

## [0.3.0](https://github.com/uvw/polymine/compare/v0.2.0...v0.3.0) (2026-11-29)

### Features

- **app:** install and label the app in every language it speaks
  ([#53](https://github.com/uvw/polymine/issues/53))
  ([1e3385b](https://github.com/uvw/polymine/commit/1e3385ba89b10098015ec7b8f09eb77f7de5a7de))
- **ui:** mirror the window for right-to-left languages
  ([#50](https://github.com/uvw/polymine/issues/50))
  ([78c8dad](https://github.com/uvw/polymine/commit/78c8dad68d21fb4e08336c24f161eb80beb85225))
- **ui:** plural forms, localized numbers, and whole sentences for translation
  ([#46](https://github.com/uvw/polymine/issues/46))
  ([1187aa2](https://github.com/uvw/polymine/commit/1187aa2c5a0f6e8dad3af2528259e9c8bdf945a0))
- **ui:** translate polymine into 17 languages
  ([#54](https://github.com/uvw/polymine/issues/54))
  ([63e432d](https://github.com/uvw/polymine/commit/63e432d9f0aa22467109ab372f5901a7490d531c))

### Bug fixes

- **app:** send errors to the UI as codes it words in the player's language
  ([#48](https://github.com/uvw/polymine/issues/48))
  ([e4630e4](https://github.com/uvw/polymine/commit/e4630e40c7bdda1e2b3c59b76fd3d2cbdf25b995))
- **deps:** bump tauri from 2.12.6 to 2.12.7 in the tauri group across 1
  directory ([#57](https://github.com/uvw/polymine/issues/57))
  ([207644e](https://github.com/uvw/polymine/commit/207644e864500feb2d31437d19f25a492bc8f266))
- **deps:** bump the cargo group across 1 directory with 2 updates
  ([#59](https://github.com/uvw/polymine/issues/59))
  ([f771ec2](https://github.com/uvw/polymine/commit/f771ec22fc5fd9bd955386515937ae0b15840208))
- **themes:** word the reasons a theme didn't load in the player's language
  ([#49](https://github.com/uvw/polymine/issues/49))
  ([e0840f7](https://github.com/uvw/polymine/commit/e0840f7df5d4824a21d5022dea0ee66caa335ae0))
- **ui:** keep the toolbar's buttons off the timer in a narrow window
  ([#56](https://github.com/uvw/polymine/issues/56))
  ([1338a5f](https://github.com/uvw/polymine/commit/1338a5f9d7efdbbd54b9412e57e9faa9c4688dde))
- **ui:** make room for longer translated text
  ([#51](https://github.com/uvw/polymine/issues/51))
  ([1e211e3](https://github.com/uvw/polymine/commit/1e211e34d514fa4904707f5d22f22971bb36a6de))

## [0.2.0](https://github.com/uvw/polymine/compare/v0.1.1...v0.2.0) (2026-11-24)

### Features

- **cli:** switch a running instance's theme and ask it for its folders
  ([#41](https://github.com/uvw/polymine/issues/41))
  ([0ed0542](https://github.com/uvw/polymine/commit/0ed0542a4a628fb965c5cb2393c4b8eb6c98a9ed))
- **macos:** show the theme's icon in the dock
  ([#40](https://github.com/uvw/polymine/issues/40))
  ([956f1f1](https://github.com/uvw/polymine/commit/956f1f1fd05c5483050d63b2a6f00648dc7110b8))

### Bug fixes

- **app:** answer and recover when a command panics
  ([#39](https://github.com/uvw/polymine/issues/39))
  ([7595eb4](https://github.com/uvw/polymine/commit/7595eb43b20b3d478b3eed1750b3972240e34dd3))
- clear the open code scanning and dependabot findings
  ([#33](https://github.com/uvw/polymine/issues/33))
  ([74b1bd9](https://github.com/uvw/polymine/commit/74b1bd9619432bb880f0fcf92a1320cce34d63ec))
- **deps:** update cookie to 0.18.3 for RUSTSEC-2026-0594
  ([#31](https://github.com/uvw/polymine/issues/31))
  ([4e90b19](https://github.com/uvw/polymine/commit/4e90b19b3393ce213f7a7de6bef6412aab1acac1))
- **macos:** keep the traffic lights still while the window resizes
  ([#35](https://github.com/uvw/polymine/issues/35))
  ([36d2cfd](https://github.com/uvw/polymine/commit/36d2cfd086f3d298a5f298e88de2670a81f9139c))
- **themes:** refuse svg references outside the file
  ([#38](https://github.com/uvw/polymine/issues/38))
  ([1007eb6](https://github.com/uvw/polymine/commit/1007eb6b395f2c32516f66d64c2f05d1dc4b0192))
- **ui:** hit-test the board only for pointer moves that need it
  ([#30](https://github.com/uvw/polymine/issues/30))
  ([19dfa05](https://github.com/uvw/polymine/commit/19dfa05b8bb4612fef4dacaf35d9669d9d8ac059))
- **ui:** resize the board's canvas once a window resize settles
  ([#36](https://github.com/uvw/polymine/issues/36))
  ([60a7a0e](https://github.com/uvw/polymine/commit/60a7a0e8e8887b6dac31930a18e3214d3608d2b3))
- **ui:** stop pixi's system ticker so an idle board draws no frames
  ([#29](https://github.com/uvw/polymine/issues/29))
  ([2833a28](https://github.com/uvw/polymine/commit/2833a28a2a0c0312496f5a074b77e68eec0387e3))
- **ui:** stop the pause animation once it has settled and while the window is
  away ([#34](https://github.com/uvw/polymine/issues/34))
  ([a7f2eb6](https://github.com/uvw/polymine/commit/a7f2eb6017833c6abbc604f0f4a6b984755744f6))

## [0.1.1](https://github.com/uvw/polymine/compare/v0.1.0...v0.1.1) (2026-11-23)

### Bug fixes

- **ui:** hide a pinned hint while the game is paused
  ([#24](https://github.com/uvw/polymine/issues/24))
  ([068bd96](https://github.com/uvw/polymine/commit/068bd96f0b9356180e6d2097d4ec0f5e7dcc4bb7))
- **ui:** link the repository from the About dialog
  ([#27](https://github.com/uvw/polymine/issues/27))
  ([7df2986](https://github.com/uvw/polymine/commit/7df2986f3f056005fafd9065bf41c44bed858c38))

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
