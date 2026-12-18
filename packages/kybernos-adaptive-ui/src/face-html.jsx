// Built into face-html.js, where « react » is html.js: what the host gives to the screens of the Mac.
import React from "react"
import { Bare } from "./face.jsx"
import { toText } from "./html.js"
import css from "./face.css"

export const faceHtml = (face, size) => toText(<Bare face={face} size={size} />)
export { css as faceCss }
