import { Component } from "react";
import { useLocation, useNavigationType } from "react-router-dom";
import { keepPlace, placeOf } from "../utils/keptPages";
import { TAB_PATHS } from "../constants/tabs";

// A class for getSnapshotBeforeUpdate: the only moment that still has the old page's scroll position.
class Keeper extends Component {
  componentDidMount() {
    window.history.scrollRestoration = "manual";
  }

  getSnapshotBeforeUpdate(prev) {
    if (prev.page !== this.props.page) keepPlace(prev.page, window.scrollY);
    return null;
  }

  componentDidUpdate(prev) {
    const { page, returning } = this.props;
    if (prev.page !== page) window.scrollTo(0, returning ? placeOf(page) : 0);
  }

  render() {
    return null;
  }
}

/**
 * The only code that moves the scroll on navigation. Going back, or to a tab, shows the page where it was left;
 * a newly opened page starts at the top. History entries of the same page (an open sheet) leave it alone.
 */
export default function ScrollKeeper() {
  const { pathname, search } = useLocation();
  const returning = useNavigationType() === "POP" || TAB_PATHS.includes(pathname);
  return <Keeper page={pathname + search} returning={returning} />;
}
